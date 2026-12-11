import path from "node:path";
import type { OmlModule, Platform, Portfolio } from "../types";
import { isZip } from "./zip";
import { OML_MAGIC, inspectOmlBinary, parseOmlBinary } from "./oml-binary";
import { parsePackageZip } from "./package-zip";
import { parseOutDocXml } from "./outdoc-xml";
import { parseSnapshot } from "./snapshot";
import { looksLikeXml } from "./xml";
import {
  ODC_ASSET_LABEL,
  classifyOml,
  odcAssetKind,
  type PlatformVerdict,
} from "./platform-detect";

export * from "./zip";
export * from "./xml";
export * from "./module-shell";
export * from "./oml-fragments";
export * from "./oml-binary";
export * from "./package-zip";
export * from "./outdoc-xml";
export * from "./snapshot";
export * from "./platform-detect";

export type DetectedFormat = "oml" | "zip" | "xml" | "json" | "unknown";

export function detectFormat(fileName: string, buf: Buffer): DetectedFormat {
  if (buf.subarray(0, 3).toString("latin1") === OML_MAGIC) return "oml";
  if (isZip(buf)) return "zip";

  const head = buf.subarray(0, 4096).toString("utf8").trimStart();
  if (head.startsWith("{") || head.startsWith("[")) return "json";
  if (looksLikeXml(head)) return "xml";

  const ext = path.extname(fileName).toLowerCase();
  if (ext === ".oml") return "oml";
  if ([".oap", ".osp", ".zip"].includes(ext)) return "zip";
  if (ext === ".xml") return "xml";
  if (ext === ".json") return "json";
  return "unknown";
}

export interface ParseFileOptions {
  fileName: string;
  platform?: Platform;
  app?: string;
}

export interface ParseFileResult {
  format: DetectedFormat;
  modules: OmlModule[];
  /** Present only when the file was a full hub snapshot. */
  portfolio?: Portfolio;
  notes: string[];
  /** What the file says about its platform, per module, with the evidence. */
  verdicts: { module: string; verdict: PlatformVerdict }[];
}

export interface ImportPolicy {
  /**
   * Accept a traditional OutSystems 11 module, or a file whose platform cannot
   * be proved. Off by default: the hub takes ODC assets from dropped files, and
   * an O11 module is read through Service Studio's MCP server instead, which is
   * the only source that gives its logic.
   */
  allowTraditional?: boolean;
}

export interface ImportDecision {
  accepted: OmlModule[];
  rejected: { module: string; platform: Platform | "Unknown"; reason: string }[];
  notes: string[];
}

/**
 * Applies the policy to a parsed file.
 *
 * A hub snapshot is exempt: it is the hub's own model being moved between
 * machines, not an OutSystems file, and it can legitimately hold O11 modules
 * that a Service Studio sync read properly.
 */
export function applyImportPolicy(
  result: ParseFileResult,
  policy: ImportPolicy = {},
): ImportDecision {
  if (policy.allowTraditional || result.format === "json") {
    return { accepted: result.modules, rejected: [], notes: [] };
  }

  const accepted: OmlModule[] = [];
  const rejected: ImportDecision["rejected"] = [];
  const notes: string[] = [];

  for (const mod of result.modules) {
    const verdict = result.verdicts.find((entry) => entry.module === mod.name)?.verdict;
    const platform = verdict?.platform ?? mod.platform;
    if (platform === "ODC") {
      accepted.push(mod);
      continue;
    }

    const why = verdict?.evidence.join("; ") ?? "the file names no platform";
    rejected.push({
      module: mod.name,
      platform,
      reason:
        platform === "O11"
          ? `${mod.name} reads as an OutSystems 11 module (${why}), so it was not imported.`
          : `${mod.name} does not say which platform it is from (${why}), so it was not imported — ` +
            `this is "I cannot prove it", not "it is OutSystems 11".`,
    });
  }

  if (rejected.length > 0) {
    const unprovable = rejected.some((entry) => entry.platform !== "O11");
    notes.push(
      "Dropped files are taken as ODC assets: an app (web or mobile), an agentic app, a library or " +
        "a mobile library. For an OutSystems 11 module, connect Service Studio's MCP server, which " +
        "reads its screens, flows and queries properly, instead of a .oml the platform encrypts.",
    );
    if (unprovable) {
      notes.push(
        'If you know it is an ODC asset, set "These files are" to ODC and drop it again: your word ' +
          "settles it and the file is imported for what it is. An encrypted .oml still gives only a " +
          "shell either way, so for a real ODC inventory sign in to the tenant and sync instead.",
      );
    } else {
      notes.push(
        'To import it anyway, as a shell with its gaps recorded, set "These files are" to OutSystems 11.',
      );
    }
  }

  return { accepted, rejected, notes };
}

/**
 * Single entry point for every offline import: the upload route, the CLI and the
 * tests all go through here, so a file behaves the same wherever it is dropped.
 */
export function parseFile(buf: Buffer, opts: ParseFileOptions): ParseFileResult {
  const format = detectFormat(opts.fileName, buf);

  switch (format) {
    case "oml": {
      const inspection = inspectOmlBinary(buf);
      const name = path.basename(opts.fileName).replace(/\.oml$/i, "");
      const read = classifyOml(inspection, name);
      // You know what you exported, and an encrypted file often cannot prove it
      // either way, so a declared platform is evidence and it wins.
      const verdict: PlatformVerdict = opts.platform
        ? {
            platform: opts.platform,
            assetKind:
              opts.platform === "ODC"
                ? (read.assetKind ?? odcAssetKind(name, inspection.headerText ?? ""))
                : undefined,
            evidence: [
              `you told the hub this file is ${opts.platform === "ODC" ? "an ODC asset" : "an OutSystems 11 module"}`,
              `read on its own it would have been ${
                read.platform === "Unknown" ? "unprovable" : read.platform
              }: ${read.evidence.join("; ")}`,
            ],
          }
        : read;
      const parsed = parseOmlBinary(buf, {
        name,
        platform: opts.platform ?? (verdict.platform === "Unknown" ? undefined : verdict.platform),
        kind: verdict.assetKind,
        app: opts.app,
        sourcePath: opts.fileName,
      });
      const notes = [
        `${opts.fileName}: ${(buf.length / 1024).toFixed(0)} KB, ` +
          `${inspection.fragments.length} readable fragment(s)` +
          (inspection.versionHint ? `, platform version ${inspection.versionHint}` : ""),
        `${name} reads as ${
          verdict.platform === "ODC"
            ? `an ODC ${ODC_ASSET_LABEL[verdict.assetKind ?? "ODCApp"]}`
            : verdict.platform === "O11"
              ? "a traditional OutSystems 11 module"
              : "neither ODC nor OutSystems 11 for certain"
        }: ${verdict.evidence.join("; ")}.`,
      ];
      if (inspection.fragments.length === 0) {
        notes.push(
          `${parsed.name} could be read only as a shell: its name, size, platform version and ` +
            `digest are known, and the audit will not pretend it read the model.`,
          `This module's fragments are encrypted, so a dropped .oml cannot give screens, logic, ` +
            `SQL or JavaScript. Connect Service Studio's MCP server (O11) or the ODC APIs for those, ` +
            `under "Connect an environment once" below.`,
        );
      }
      return { format, modules: [parsed], notes, verdicts: [{ module: name, verdict }] };
    }

    case "zip": {
      const result = parsePackageZip(buf, {
        fileName: opts.fileName,
        platform: opts.platform,
        app: opts.app,
      });
      // `.oap` and `.osp` are OutSystems 11 application packages by definition;
      // any other archive is judged on what it says about itself.
      const packaged = /\.(oap|osp)$/i.test(opts.fileName);
      return {
        format,
        modules: result.modules,
        notes: result.notes,
        verdicts: result.modules.map((mod) => ({
          module: mod.name,
          verdict: {
            platform: packaged ? ("O11" as const) : (opts.platform ?? ("Unknown" as const)),
            evidence: [
              packaged
                ? `${path.extname(opts.fileName)} is an OutSystems 11 application package`
                : opts.platform
                  ? `the import was told this package is ${opts.platform}`
                  : "an archive alone does not say which platform it came from",
            ],
          },
        })),
      };
    }

    case "xml": {
      const modules = parseOutDocXml(buf.toString("utf8"), {
        fileName: opts.fileName,
        platform: opts.platform,
        app: opts.app,
      });
      return {
        format,
        modules,
        notes: [`${opts.fileName}: ${modules.length} module(s) read from XML.`],
        verdicts: modules.map((mod) => ({
          module: mod.name,
          verdict: {
            platform: opts.platform ?? ("Unknown" as const),
            evidence: [
              opts.platform
                ? `the import was told this XML is ${opts.platform}`
                : "model XML does not name its platform",
            ],
          },
        })),
      };
    }

    case "json": {
      const result = parseSnapshot(buf.toString("utf8"), opts.fileName);
      return {
        format,
        modules: result.modules,
        portfolio: result.portfolio,
        notes: result.notes,
        verdicts: result.modules.map((mod) => ({
          module: mod.name,
          verdict: {
            platform: mod.platform,
            evidence: ["a hub snapshot records the platform each module was read from"],
          },
        })),
      };
    }

    default:
      return {
        format,
        modules: [],
        verdicts: [],
        notes: [
          `${opts.fileName} was not recognised. The hub reads .oml module exports, ` +
            `.oap/.osp/.zip packages, OutSystems model XML and hub snapshot JSON.`,
        ],
      };
  }
}

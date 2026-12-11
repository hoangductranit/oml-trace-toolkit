import path from "node:path";
import type { OmlModule, Platform, Portfolio } from "../types";
import { isZip } from "./zip";
import { OML_MAGIC, inspectOmlBinary, parseOmlBinary } from "./oml-binary";
import { parsePackageZip } from "./package-zip";
import { parseOutDocXml } from "./outdoc-xml";
import { parseSnapshot } from "./snapshot";
import { looksLikeXml } from "./xml";

export * from "./zip";
export * from "./xml";
export * from "./module-shell";
export * from "./oml-fragments";
export * from "./oml-binary";
export * from "./package-zip";
export * from "./outdoc-xml";
export * from "./snapshot";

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
      const parsed = parseOmlBinary(buf, {
        name: path.basename(opts.fileName).replace(/\.oml$/i, ""),
        platform: opts.platform,
        app: opts.app,
        sourcePath: opts.fileName,
      });
      const notes = [
        `${opts.fileName}: ${(buf.length / 1024).toFixed(0)} KB, ` +
          `${inspection.fragments.length} readable fragment(s)` +
          (inspection.versionHint ? `, platform version ${inspection.versionHint}` : ""),
      ];
      if (inspection.fragments.length === 0) {
        notes.push(
          `${parsed.name} is now in the cache as a shell: its name, size, platform version and ` +
            `digest are known, and the audit will not pretend it read the model.`,
          `This module's fragments are encrypted, so a dropped .oml cannot give screens, logic, ` +
            `SQL or JavaScript. Connect Service Studio's MCP server (O11) or the ODC APIs for those, ` +
            `under "Connect an environment once" below.`,
        );
      }
      return { format, modules: [parsed], notes };
    }

    case "zip": {
      const result = parsePackageZip(buf, {
        fileName: opts.fileName,
        platform: opts.platform,
        app: opts.app,
      });
      return { format, modules: result.modules, notes: result.notes };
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
      };
    }

    case "json": {
      const result = parseSnapshot(buf.toString("utf8"), opts.fileName);
      return {
        format,
        modules: result.modules,
        portfolio: result.portfolio,
        notes: result.notes,
      };
    }

    default:
      return {
        format,
        modules: [],
        notes: [
          `${opts.fileName} was not recognised. The hub reads .oml module exports, ` +
            `.oap/.osp/.zip packages, OutSystems model XML and hub snapshot JSON.`,
        ],
      };
  }
}

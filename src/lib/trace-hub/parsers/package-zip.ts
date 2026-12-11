import crypto from "node:crypto";
import path from "node:path";
import type { CodeFragment, CodeLang, OmlModule, Platform } from "../types";
import { isZip, readZip } from "./zip";
import { parseOmlBinary } from "./oml-binary";
import { emptyModule, inferKindFromName, inferLayerFromName } from "./module-shell";
import { buildModuleFromFragments } from "./oml-fragments";
import { looksLikeXml } from "./xml";

/**
 * Reads the ZIP-shaped OutSystems packages.
 *
 * `.oap` / `.osp` carry the `.oml` modules themselves. The LifeTime "download
 * source code" and ODC SAST packages instead carry generated C#, JavaScript and
 * CSS per module. Both are useful: the first gives the model, the second gives
 * readable embedded code even when the `.oml` fragments are encrypted, so a
 * package import merges whatever each entry can contribute.
 */
const LANG_BY_EXT: Record<string, CodeLang> = {
  ".js": "javascript",
  ".mjs": "javascript",
  ".jsx": "javascript",
  ".ts": "javascript",
  ".css": "css",
  ".scss": "css",
  ".sql": "sql",
  ".cs": "csharp",
};

/** Paths that are build output or vendor code rather than developer code. */
const SKIP_PATTERNS = [
  /node_modules\//i,
  /\/lib\/osui/i,
  /outsystemsui/i,
  /\.min\.(js|css)$/i,
  /jquery/i,
  /\/bin\//i,
  /\/obj\//i,
];

function moduleNameFromPath(entryName: string): string | undefined {
  const parts = entryName.split("/").filter(Boolean);
  if (parts.length < 2) return undefined;
  // Generated-source packages are laid out as <Module>/... or <App>/<Module>/...
  const candidate = parts.length >= 3 ? parts[1] : parts[0];
  if (/^(bin|obj|src|scripts|css|js|lib|content|assets)$/i.test(candidate)) return parts[0];
  return candidate;
}

export interface PackageParseOptions {
  fileName: string;
  platform?: Platform;
  app?: string;
}

export interface PackageParseResult {
  modules: OmlModule[];
  notes: string[];
}

export function parsePackageZip(buf: Buffer, opts: PackageParseOptions): PackageParseResult {
  const notes: string[] = [];
  if (!isZip(buf)) {
    return { modules: [], notes: [`${opts.fileName} is not a ZIP container.`] };
  }

  const entries = readZip(buf);
  if (entries.length === 0) {
    return { modules: [], notes: [`${opts.fileName} has no readable ZIP entries.`] };
  }

  const appName =
    opts.app ?? path.basename(opts.fileName).replace(/\.(oap|osp|zip)$/i, "") ?? undefined;
  const byModule = new Map<string, OmlModule>();

  /* 1. real module exports inside the package */
  for (const entry of entries) {
    if (!/\.oml$/i.test(entry.name)) continue;
    const name = path.basename(entry.name).replace(/\.oml$/i, "");
    const mod = parseOmlBinary(entry.buffer, {
      name,
      platform: opts.platform,
      app: appName,
      sourcePath: `${opts.fileName}:${entry.name}`,
    });
    mod.sourceKind = "package-zip";
    byModule.set(name.toLowerCase(), mod);
  }

  /* 2. XML model fragments shipped alongside (manifest and element trees) */
  const xmlFragments = entries
    .filter((e) => /\.xml$/i.test(e.name) && e.buffer.length < 8_000_000)
    .map((e) => ({ name: path.basename(e.name), xml: e.buffer.toString("utf8") }))
    .filter((f) => looksLikeXml(f.xml));

  for (const fragment of xmlFragments) {
    const target = /(?:^|[./])(\w+)\.(?:model|elements|espace)\.xml$/i.exec(fragment.name)?.[1];
    const key = (target ?? "").toLowerCase();
    const existing = key ? byModule.get(key) : undefined;
    if (existing) {
      const enriched = buildModuleFromFragments(existing, [fragment]);
      byModule.set(key, { ...enriched, extractionGaps: existing.extractionGaps });
    }
  }

  /* 3. readable generated code: JavaScript, CSS, SQL and extension C# */
  const fragmentsByModule = new Map<string, CodeFragment[]>();
  for (const entry of entries) {
    const ext = path.extname(entry.name).toLowerCase();
    const lang = LANG_BY_EXT[ext];
    if (!lang) continue;
    if (SKIP_PATTERNS.some((re) => re.test(entry.name))) continue;
    if (entry.buffer.length > 2_000_000) continue;

    const owner = moduleNameFromPath(entry.name) ?? appName ?? "Package";
    const list = fragmentsByModule.get(owner.toLowerCase()) ?? [];
    list.push({
      name: entry.name,
      lang,
      owner,
      ownerKind: "Module",
      code: entry.buffer.toString("utf8"),
      extracted: true,
    });
    fragmentsByModule.set(owner.toLowerCase(), list);
  }

  for (const [key, fragments] of fragmentsByModule) {
    const existing = byModule.get(key);
    if (existing) {
      existing.codeFragments = [...existing.codeFragments, ...fragments];
      continue;
    }
    const name = fragments[0]?.owner ?? key;
    const shell = emptyModule({
      key: `pkg:${crypto.createHash("sha256").update(`${opts.fileName}:${name}`).digest("hex").slice(0, 16)}`,
      name,
      platform: opts.platform ?? "O11",
      kind: inferKindFromName(name),
      layer: inferLayerFromName(name),
      app: appName,
      sourceKind: "package-zip",
      sourcePath: opts.fileName,
    });
    shell.codeFragments = fragments;
    shell.extractionGaps = [
      {
        area: "model",
        reason:
          "this package carries generated code for the module but no module export, so screens, logic flows and entities are not in it",
        remedy:
          "Import the module's .oml, or sync the module from Service Studio (O11) or the ODC APIs, to add the model to this code.",
      },
    ];
    byModule.set(key, shell);
  }

  const modules = [...byModule.values()];
  notes.push(
    `${opts.fileName}: ${entries.length} entries, ${modules.length} module(s), ` +
      `${[...fragmentsByModule.values()].reduce((n, f) => n + f.length, 0)} code file(s).`,
  );
  return { modules, notes };
}

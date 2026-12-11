import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  ConnectorError,
  emptyPortfolio,
  matchesInclude,
  type AssetCatalog,
  type Connector,
  type ConnectionProfile,
  type ConnectorContext,
  type ConnectorResult,
} from "./types";
import type { OmlModule } from "../types";
import { applyImportPolicy, parseFile } from "../parsers";
import { probeContainer } from "../parsers/probe-core";

/**
 * The app you have open in ODC Studio, read from this machine.
 *
 * ODC Studio has no local MCP server — in OutSystems' own split, the local
 * server is the O11 Service Studio one, and ODC's is the tenant endpoint. What
 * ODC Studio does leave on the machine is the app it has open: an AutoSave copy
 * it keeps while the app is open and deletes when the app is closed, plus
 * whatever you exported or opened yourself. Those are `.oml` containers, so the
 * hub reads them with the same reader as a dropped file: as far as the format
 * allows, with the rest reported as a gap rather than guessed.
 *
 * This reads the machine the hub runs on. Where the hub is on a server and ODC
 * Studio is on a laptop, this connector has nothing to find and says so.
 */

/** Extensions worth opening. `.bak` is ODC Studio's AutoSave of a live app. */
const READABLE = new Set([".oml", ".bak", ".oap", ".osp", ".zip", ".xml"]);

const MIN_BYTES = 256;
const MAX_DEPTH = 4;
const MAX_ENTRIES = 20_000;
const MAX_FILES = 60;

/** Where ODC Studio keeps things, per platform, newest-first when they exist. */
export function studioRoots(profile?: ConnectionProfile): string[] {
  const home = os.homedir();
  const roots: string[] = [];
  if (profile?.localPath) roots.push(profile.localPath);

  if (process.platform === "win32") {
    const local = process.env.LOCALAPPDATA ?? path.join(home, "AppData", "Local");
    const roaming = process.env.APPDATA ?? path.join(home, "AppData", "Roaming");
    roots.push(
      path.join(local, "OutSystems", "ODC Studio"),
      path.join(roaming, "OutSystems", "ODC Studio"),
      path.join(local, "Temp", "OutSystemsTemp"),
    );
  } else if (process.platform === "darwin") {
    roots.push(
      path.join(home, "Library", "Application Support", "OutSystems", "ODC Studio"),
      path.join(home, "Library", "Application Support", "OutSystems"),
      path.join(home, "Library", "Caches", "OutSystems"),
    );
  } else {
    roots.push(path.join(home, ".local", "share", "OutSystems"), path.join(home, ".outsystems"));
  }
  roots.push(path.join(home, "Documents", "OutSystems"));
  return roots.filter((root, index) => roots.indexOf(root) === index);
}

export interface StudioFile {
  /** Absolute path, which is also the asset key: it is what gets read. */
  file: string;
  name: string;
  modifiedAt: string;
  bytes: number;
  /** True for ODC Studio's AutoSave copy, which exists only while open. */
  autoSave: boolean;
}

/** One bounded walk of a root. Studio folders are small; a home folder is not. */
function walk(root: string, budget: { left: number }): string[] {
  const found: string[] = [];
  const stack: { dir: string; depth: number }[] = [{ dir: root, depth: 0 }];
  while (stack.length > 0 && budget.left > 0) {
    const { dir, depth } = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (budget.left-- <= 0) break;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < MAX_DEPTH) stack.push({ dir: full, depth: depth + 1 });
      } else if (entry.isFile() && READABLE.has(path.extname(entry.name).toLowerCase())) {
        found.push(full);
      }
    }
  }
  return found;
}

/**
 * Whether ODC Studio is running, so the hub can say whether an AutoSave copy
 * belongs to an app that is open right now.
 */
export function studioRunning(): { running: boolean; detail?: string } {
  try {
    const output =
      process.platform === "win32"
        ? execFileSync("tasklist", ["/fi", "imagename eq ODCStudio.exe"], { encoding: "utf8", timeout: 4000 })
        : execFileSync("ps", ["-A", "-o", "comm="], { encoding: "utf8", timeout: 4000 });
    const line = output
      .split(/\r?\n/)
      .find((entry) => /odcstudio/i.test(entry) || /ODC Studio/i.test(entry));
    return line ? { running: true, detail: line.trim().slice(0, 120) } : { running: false };
  } catch {
    return { running: false, detail: "this machine would not say which processes are running" };
  }
}

/** What ODC Studio has left on this machine, newest first. */
export function discover(profile?: ConnectionProfile): {
  files: StudioFile[];
  roots: { root: string; exists: boolean; files: number }[];
} {
  const budget = { left: MAX_ENTRIES };
  const roots: { root: string; exists: boolean; files: number }[] = [];
  const seen = new Set<string>();
  const files: StudioFile[] = [];

  for (const root of studioRoots(profile)) {
    const exists = fs.existsSync(root);
    const hits = exists ? walk(root, budget) : [];
    roots.push({ root, exists, files: hits.length });
    for (const file of hits) {
      if (seen.has(file)) continue;
      seen.add(file);
      let stat: fs.Stats;
      try {
        stat = fs.statSync(file);
      } catch {
        continue;
      }
      if (stat.size < MIN_BYTES) continue;
      files.push({
        file,
        name: appNameOf(file),
        modifiedAt: stat.mtime.toISOString(),
        bytes: stat.size,
        autoSave: /autosave/i.test(file),
      });
    }
  }

  files.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  return { files: files.slice(0, MAX_FILES), roots };
}

/** The app's name as the file carries it, with AutoSave's decoration removed. */
function appNameOf(file: string): string {
  const base = path.basename(file).replace(/\.(oml|bak|oap|osp|zip|xml)$/i, "");
  return base.replace(/[._-]?\d{4}[-_]?\d{2}[-_]?\d{2}.*$/, "").replace(/[._-]?autosave$/i, "") || base;
}

/** An `.oml` under another extension is still an `.oml` to the reader. */
const readAs = (file: StudioFile): string =>
  path.extname(file.file).toLowerCase() === ".bak" ? `${file.name}.oml` : path.basename(file.file);

export const odcStudioConnector: Connector = {
  kind: "odc-studio",
  label: "ODC Studio (open on this machine)",
  depth:
    "The app ODC Studio has open on this machine, from the copy it keeps on disk. Read as far as the .oml container allows: an encrypted payload gives the header's facts and a measured gap, not an invented model.",
  requiredSecrets: [],

  // Local files, so there is no environment to choose; what the app is deployed
  // to is a tenant question, not something a file on disk can answer.
  environmentScoped: false,

  credentialHelp: {
    summary:
      "No credential and no network. ODC Studio keeps the app you have open on this machine — an AutoSave copy while it is open, plus anything you exported — and the hub reads those files where they lie. It reads the machine the hub itself runs on, so run the hub on your own laptop for this connection.",
    steps: [
      "Open the app in ODC Studio and leave it open: the AutoSave copy is deleted when the app is closed.",
      "Add this connection. Leave the folder empty to use ODC Studio's own folder for your platform, or name a folder of exported .oml files.",
      "Sync, and pick the app from the list of what was found.",
    ],
  },

  async listAssets(profile: ConnectionProfile): Promise<AssetCatalog> {
    const { files, roots } = discover(profile);
    const studio = studioRunning();
    const notes = [
      studio.running
        ? "ODC Studio is running on this machine."
        : `ODC Studio does not appear to be running${studio.detail ? ` (${studio.detail})` : ""}.`,
      ...roots.map(
        (root) =>
          `${root.root}: ${root.exists ? `${root.files} candidate file(s)` : "not on this machine"}`,
      ),
    ];
    if (files.length === 0) {
      notes.push(
        "Nothing to read here. ODC Studio keeps its AutoSave copy only while the app is open, and this connection reads the machine the hub runs on.",
      );
    }

    return {
      assets: files.map((file) => ({
        key: file.file,
        name: file.name,
        platform: "ODC" as const,
        kind: file.autoSave ? "open in ODC Studio (AutoSave)" : path.extname(file.file).slice(1).toLowerCase(),
        description: `${(file.bytes / 1024).toFixed(0)} KB · saved ${new Date(file.modifiedAt).toLocaleString()} · ${file.file}`,
      })),
      notes,
      warnings: [],
    };
  },

  async fetchPortfolio(profile: ConnectionProfile, ctx: ConnectorContext): Promise<ConnectorResult> {
    const notes: string[] = [];
    const warnings: string[] = [];
    const { files, roots } = discover(profile);
    const studio = studioRunning();

    if (files.length === 0) {
      throw new ConnectorError(
        "Nothing of ODC Studio's was found on this machine.",
        `Looked in: ${roots.map((r) => `${r.root}${r.exists ? "" : " (absent)"}`).join(", ")}. ` +
          "ODC Studio keeps its AutoSave copy only while the app is open, and this connection reads the machine the hub runs on — not a laptop elsewhere. You can also name a folder of exported .oml files on the connection.",
      );
    }

    notes.push(
      studio.running ? "ODC Studio is running on this machine." : "ODC Studio does not appear to be running.",
    );

    // The picker hands back absolute paths; a typed name is matched by app name.
    const wanted = ctx.include ?? profile.include;
    const chosen = files.filter(
      (file) =>
        !wanted ||
        wanted.length === 0 ||
        wanted.includes(file.file) ||
        matchesInclude(file.name, wanted, ctx.includeMatch ?? profile.includeMatch),
    );
    notes.push(
      wanted && wanted.length > 0
        ? `${chosen.length} of ${files.length} file(s) in scope.`
        : `${files.length} file(s) found.`,
    );

    const modules: OmlModule[] = [];
    for (const file of chosen) {
      ctx.onProgress?.(`Reading ${file.name} from ${file.autoSave ? "ODC Studio's AutoSave" : "disk"}…`);
      let bytes: Buffer;
      try {
        bytes = fs.readFileSync(file.file);
      } catch (error) {
        warnings.push(`${file.name}: ${file.file} could not be read (${(error as Error).message}).`);
        continue;
      }

      // ODC Studio only ever holds ODC apps, and an encrypted container often
      // proves no platform, so the connector's own platform settles it.
      const parsed = parseFile(bytes, { fileName: readAs(file), platform: "ODC" });
      const decision = applyImportPolicy(parsed);
      notes.push(...parsed.notes, ...decision.notes);
      for (const rejected of decision.rejected) warnings.push(`${file.name}: ${rejected.reason}`);

      const read = decision.accepted.map((mod) => ({
        ...mod,
        sourceKind: file.autoSave ? ("odc-studio-autosave" as const) : ("odc-studio-file" as const),
      }));
      if (read.length === 0) {
        warnings.push(`${file.name}: nothing in ${path.basename(file.file)} could be read as a model.`);
      }

      const empty = read.every(
        (mod) => mod.entities.length === 0 && mod.screens.length === 0 && mod.actions.length === 0,
      );
      if (empty) {
        const probe = probeContainer(bytes, path.basename(file.file));
        if (probe) {
          notes.push(
            `${file.name}: container probe — ${probe.verdict}${
              probe.readableStreams.length > 0
                ? ` (${probe.readableStreams.length} stream(s) expanded)`
                : ""
            }.`,
          );
          if (probe.namesInTheClear.length > 0) {
            notes.push(
              `${file.name}: names readable in the container: ${probe.namesInTheClear.slice(0, 12).join(", ")}.`,
            );
          }
        }
      }

      for (const mod of read) {
        notes.push(
          `${file.name}: read from ${file.file}${file.autoSave ? ", ODC Studio's copy of the open app" : ""}` +
            ` — ${mod.entities.length} entit(ies), ${mod.screens.length} screen(s), ${mod.actions.length} action(s).`,
        );
        modules.push(mod);
      }
    }

    return { portfolio: emptyPortfolio(profile, modules), notes, warnings };
  },
};

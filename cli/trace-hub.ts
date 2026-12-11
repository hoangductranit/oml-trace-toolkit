#!/usr/bin/env node
/**
 * The OML Trace Hub command line.
 *
 * Every command reads the local SQLite cache, so each one is a few milliseconds
 * and costs nothing. This is the surface an AI coding agent should use: instead
 * of pasting a module into a prompt, it asks a question and gets back the three
 * lines that answer it.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  closeDb,
  dbExists,
  dbPath,
  hubDir,
  openDb,
  type Db,
} from "../src/lib/trace-hub/db/connection";
import { clearCache, indexPortfolio, removeModules, writeFindings } from "../src/lib/trace-hub/db/indexer";
import {
  activePortfolioId,
  entityTouch,
  findReferences,
  hubOverview,
  listExtractionGaps,
  listPortfolios,
  listSyncState,
  loadPortfolio,
  search,
  setActivePortfolio,
} from "../src/lib/trace-hub/db/queries";
import { demoPortfolio } from "../src/lib/trace-hub/demo/portfolio";
import { analyzePortfolio, RULE_CATALOG, rulesByCategory } from "../src/lib/trace-hub/analyzer";
import { investigate } from "../src/lib/trace-hub/investigator";
import { buildGraph, entryPaths, refKey } from "../src/lib/trace-hub/graph";
import { applyImportPolicy, parseFile } from "../src/lib/trace-hub/parsers";
import { inspectOmlBinary } from "../src/lib/trace-hub/parsers/oml-binary";
import { ODC_ASSET_LABEL, classifyOml } from "../src/lib/trace-hub/parsers/platform-detect";
import { normalizePortfolio } from "../src/lib/trace-hub/model";
import {
  CONNECTORS,
  connectorFor,
  forgetSecrets,
  loadProfiles,
  describeCatalog,
  describeStudio,
  studioUrlFrom,
  listAssets,
  listEnvironments,
  secretReader,
  missingSecrets,
  normalizeHost,
  saveSecrets,
  secretSources,
  syncProfile,
  upsertProfile,
  vaultLocation,
  type ConnectionProfile,
} from "../src/lib/trace-hub/connectors";
import {
  completeSignIn,
  forgetSignIn,
  loopbackRedirect,
  signInStatus,
  startSignIn,
} from "../src/lib/trace-hub/connectors/oauth-store";
import type { Portfolio } from "../src/lib/trace-hub/types";

interface Args {
  command: string;
  positional: string[];
  flags: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): Args {
  const [command = "help", ...rest] = argv;
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (!token.startsWith("--")) {
      positional.push(token);
      continue;
    }
    const [key, inline] = token.slice(2).split("=");
    if (inline !== undefined) {
      flags[key] = inline;
    } else if (rest[i + 1] && !rest[i + 1].startsWith("--")) {
      flags[key] = rest[++i];
    } else {
      flags[key] = true;
    }
  }
  return { command, positional, flags };
}

function out(line = ""): void {
  process.stdout.write(`${line}\n`);
}

function fail(message: string, hint?: string): never {
  process.stderr.write(`${message}\n`);
  if (hint) process.stderr.write(`${hint}\n`);
  process.exit(1);
}

function openOrFail(): Db {
  if (!dbExists()) {
    fail(
      `No local cache at ${dbPath()}.`,
      "Run `npm run seed` for the demo portfolio, `npm run hub -- import <file>` to load a module export, or `npm run hub -- sync <connection>` to read an environment.",
    );
  }
  return openDb();
}

function requirePortfolio(db: Db, id?: string): Portfolio {
  const portfolio = loadPortfolio(db, id);
  if (!portfolio) fail("The cache holds no portfolio yet.");
  return portfolio;
}

const asJson = (flags: Args["flags"]) => flags.json === true || flags.json === "true";

/* ------------------------------------------------------------- commands */

function cmdStatus(args: Args): void {
  const db = openOrFail();
  const overview = hubOverview(db, args.flags.portfolio as string | undefined);
  if (!overview) fail("The cache holds no portfolio yet.");
  if (asJson(args.flags)) return out(JSON.stringify(overview, null, 2));

  const { portfolio, counts, tokens } = overview;
  out(`Portfolio   ${portfolio.name} (${portfolio.id})`);
  out(`Platforms   ${overview.platforms.map((p) => `${p.platform}: ${p.modules}`).join(", ")}`);
  out(`Synced      ${portfolio.syncedAt ?? "never"}`);
  out(
    `Contents    ${counts.modules} modules, ${counts.screens} screens, ${counts.blocks} blocks, ` +
      `${counts.actions} actions, ${counts.entities} entities, ${counts.nodes} flow nodes`,
  );
  out(
    `Code        ${counts.sqlFragments} SQL, ${counts.cssFragments} CSS, ${counts.jsFragments} JavaScript`,
  );
  out(`Findings    ${counts.findings}${counts.findings === 0 ? " (run `analyze`)" : ""}`);
  if (overview.extractionGaps > 0) {
    out(`Gaps        ${overview.extractionGaps} part(s) of the model could not be read`);
  }
  out(
    `Tokens      ${tokens.aiTokensUsed} spent; roughly ${tokens.rawMcpEstimate.toLocaleString()} would be needed to put this model in a prompt ` +
      `(${Math.round(tokens.contextWindowShare * 100)}% of a 200k window)`,
  );
  out(`Cache       ${dbPath()}`);
}

function cmdSeed(args: Args): void {
  const db = openDb();
  db.prepare("DELETE FROM hub_meta WHERE key = 'cleared_at'").run();
  const portfolio = demoPortfolio();
  const result = indexPortfolio(db, portfolio, "replace");
  setActivePortfolio(db, portfolio.id);
  const analysis = analyzePortfolio(portfolio);
  writeFindings(db, portfolio.id, analysis.findings);

  if (asJson(args.flags)) return out(JSON.stringify({ ...result, findings: analysis.findings.length }, null, 2));
  out(`Seeded the demo portfolio into ${dbPath()}.`);
  out(`${result.inserted} modules, ${result.elements} elements, ${analysis.findings.length} findings, ${result.aiTokensUsed} tokens.`);
  out("Open the hub with `npm run dev`, or ask it something with `npm run hub -- investigate \"...\"`.");
}

/**
 * Says what a file is, and why, without importing it.
 *
 * This exists because "it said my ODC file was traditional" has to be
 * answerable with facts: the container header, the version it reports, how much
 * of the model could be read, and which markers the verdict was reached on.
 */
function cmdInspect(args: Args): void {
  const file = args.positional[0];
  if (!file) fail("Name the file to inspect.", "hub inspect MyApp.oml");

  const buf = fs.readFileSync(file);
  const name = path.basename(file).replace(/\.oml$/i, "");
  const inspection = inspectOmlBinary(buf);
  const verdict = classifyOml(inspection, name);

  if (asJson(args.flags)) {
    return out(
      JSON.stringify(
        {
          file,
          bytes: inspection.byteLength,
          magicOk: inspection.magicOk,
          versionHint: inspection.versionHint,
          headerText: inspection.headerText,
          readableFragments: inspection.fragments.map((fragment) => fragment.name),
          verdict,
        },
        null,
        2,
      ),
    );
  }

  out(`${file} — ${(inspection.byteLength / 1024).toFixed(0)} KB`);
  out(`OML container      ${inspection.magicOk ? "yes" : "no, this is not an .oml"}`);
  out(`Version in header  ${inspection.versionHint ?? "none"}`);
  out(`Readable fragments ${inspection.fragments.length}`);
  if (inspection.headerText) out(`Header text        ${inspection.headerText.slice(0, 200)}`);
  out();
  out(
    `Verdict            ${
      verdict.platform === "ODC"
        ? `ODC ${ODC_ASSET_LABEL[verdict.assetKind ?? "ODCApp"]}`
        : verdict.platform === "O11"
          ? "OutSystems 11"
          : "cannot be proved either way"
    }`,
  );
  for (const line of verdict.evidence) out(`  · ${line}`);
  if (verdict.platform !== "ODC") {
    out();
    out("If you know this is an ODC asset, import it with --platform ODC and your word settles it.");
  }
}

/**
 * Hands a file to the Python container probe.
 *
 * `inspect` says what the TypeScript reader made of a file; this says what the
 * container is made of, which is the question worth asking when the reader
 * found nothing.
 */
function cmdProbe(args: Args): void {
  const file = args.positional[0];
  if (!file) fail("Name the file to probe.", "hub probe MyApp.oml");
  if (!fs.existsSync(file)) fail(`${file}: not found.`);

  const script = path.join(process.cwd(), "tools", "oml_probe.py");
  if (!fs.existsSync(script)) {
    fail("tools/oml_probe.py is missing.", "Run this from the repository root.");
  }

  try {
    const probeArgs = [script, file, ...(asJson(args.flags) ? ["--json"] : [])];
    if (typeof args.flags.carve === "string") probeArgs.push("--carve", args.flags.carve);
    out(execFileSync("python3", probeArgs, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).trimEnd());
  } catch (error) {
    fail(
      "The probe could not run.",
      `Python 3 is needed for it: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function cmdImport(args: Args): void {
  const files = args.positional;
  if (files.length === 0) {
    fail("Name at least one file to import.", "Accepts .oml, .oap, .osp, .zip, model XML and hub snapshot JSON.");
  }

  const db = openDb();
  const portfolioId = (args.flags.portfolio as string) ?? activePortfolioId(db) ?? "local";
  const existing = loadPortfolio(db, portfolioId);
  const modules = existing ? [...existing.modules] : [];
  const notes: string[] = [];
  const rejected: { module: string; reason: string }[] = [];
  const declaredRaw = (args.flags.platform as string | undefined)?.toUpperCase();
  if (declaredRaw && declaredRaw !== "ODC" && declaredRaw !== "O11") {
    fail(`--platform takes ODC or O11, not ${declaredRaw}.`);
  }
  const declared = declaredRaw as "ODC" | "O11" | undefined;
  const allowTraditional = args.flags["allow-o11"] === true || declared === "O11";

  for (const file of files) {
    if (!fs.existsSync(file)) {
      notes.push(`${file}: not found.`);
      continue;
    }
    const parsed = parseFile(fs.readFileSync(file), {
      fileName: path.basename(file),
      platform: declared,
    });
    notes.push(...parsed.notes);
    const decision = applyImportPolicy(parsed, { allowTraditional });
    notes.push(...decision.notes, ...decision.rejected.map((entry) => entry.reason));
    rejected.push(...decision.rejected);
    for (const mod of decision.accepted) {
      const index = modules.findIndex((m) => m.name.toLowerCase() === mod.name.toLowerCase());
      if (index >= 0) modules[index] = mod;
      else modules.push(mod);
    }
  }

  // A file cannot say which environment it came out of, so --environment is the
  // person's word and is recorded as such.
  const fromEnv =
    typeof args.flags.environment === "string" ? args.flags.environment.trim() : undefined;
  const portfolio: Portfolio = {
    id: portfolioId,
    name: existing?.name ?? "Imported modules",
    syncedAt: new Date().toISOString(),
    environment: fromEnv
      ? {
          platform: existing?.environment?.platform ?? declared ?? "ODC",
          host: existing?.environment?.host,
          stage: fromEnv,
        }
      : existing?.environment,
    modules,
  };
  if (fromEnv) notes.push(`Recorded as exported from ${fromEnv}, on your word: the file does not say.`);
  const result = indexPortfolio(db, portfolio, "replace");
  setActivePortfolio(db, portfolioId);
  const analysis = analyzePortfolio(portfolio);
  writeFindings(db, portfolioId, analysis.findings);

  if (asJson(args.flags)) {
    return out(
      JSON.stringify({ ...result, notes, rejected, findings: analysis.findings.length }, null, 2),
    );
  }
  for (const note of notes) out(note);
  out(
    `Cache now holds ${portfolio.modules.length} module(s); ${analysis.findings.length} findings, ${result.aiTokensUsed} tokens.`,
  );
}

/**
 * What a tenant's MCP catalog offers, and which lookup the hub matched to what.
 *
 * This is the first thing to run when a sync comes back thin: the tools are the
 * server's to name, and a lookup the hub never found is a lookup it never
 * called.
 */
async function cmdTools(args: Args): Promise<void> {
  const profiles = loadProfiles();
  const id = args.positional[0];
  const profile = profiles.find((p) => p.id === id || p.label === id) ?? profiles[0];
  if (!profile) fail("No connections yet.", "npm run hub -- connect --kind odc-mcp --host mytenant.outsystems.dev");
  if (profile.kind !== "odc-mcp" && profile.kind !== "o11-service-studio") {
    fail(
      `${profile.label} is a ${profile.kind} connection, which has no MCP catalog.`,
      "This command is for the two MCP connections: the ODC browser sign-in, and Service Studio on this machine.",
    );
  }

  if (profile.kind === "o11-service-studio") {
    const studio = await describeStudio(profile, { secret: secretReader(profile.id) });
    if (asJson(args.flags)) return out(JSON.stringify(studio, null, 2));
    out(`${studio.tools.length} read(s) offered by Service Studio on ${studio.endpoint}.`);
    out();
    out("Open right now:");
    for (const row of studio.open) {
      out(
        `  ${(row.name ?? row.tabId ?? "module").padEnd(24)} ${row.moduleType ?? "module"}${
          row.isSelected ? ", the tab in front of you" : ""
        }`,
      );
    }
    out();
    out("The catalog:");
    for (const tool of studio.tools) out(`  ${tool.name}`);
    return;
  }

  const catalog = await describeCatalog(profile, { secret: secretReader(profile.id) });
  if (asJson(args.flags)) return out(JSON.stringify(catalog, null, 2));

  out(`${catalog.tools.length} tool(s) on ${catalog.host}.`);
  out();
  out("What the hub matched:");
  for (const [what, tool] of Object.entries(catalog.matched)) {
    out(`  ${what.padEnd(12)} ${tool}`);
  }
  for (const what of catalog.missing) {
    out(`  ${what.padEnd(12)} nothing in this catalog — left empty rather than guessed`);
  }
  out();
  out("The catalog:");
  for (const tool of catalog.tools) {
    out(`  ${tool.name}${tool.usedFor ? `  ← ${tool.usedFor}` : ""}`);
    if (tool.parameters.length > 0) out(`    takes: ${tool.parameters.join(", ")}`);
    if (tool.description) out(`    ${tool.description}`);
  }
}

async function cmdSync(args: Args): Promise<void> {
  const profiles = loadProfiles();
  const id = args.positional[0];
  if (!id) {
    if (profiles.length === 0) {
      out("No connections yet. Add one with:");
      out("  npm run hub -- connect --kind odc --host mytenant.outsystems.dev --label \"ODC dev\"");
      out("  npm run hub -- connect --kind o11-service-studio --label \"Service Studio\"  # the module open in O11 Service Studio");
      out();
      out("Connectors available:");
      for (const connector of CONNECTORS) {
        out(`  ${connector.kind.padEnd(22)} ${connector.label}`);
        out(`  ${" ".repeat(22)} ${connector.depth}`);
      }
      return;
    }
    out("Connections:");
    for (const profile of profiles) {
      const missing = missingSecrets(profile);
      out(
        `  ${profile.id.padEnd(16)} ${profile.kind.padEnd(22)} ${profile.host ?? profile.mcpUrl ?? ""}` +
          (profile.lastSyncAt ? `  last sync ${profile.lastSyncAt}` : "  never synced") +
          (missing.length > 0 ? `  [needs ${missing.map((m) => m.env).join(", ")}]` : ""),
      );
    }
    out();
    out("Sync one with: npm run hub -- sync <id>");
    return;
  }

  const profile = profiles.find((p) => p.id === id);
  if (!profile) fail(`No connection called ${id}.`, `Known: ${profiles.map((p) => p.id).join(", ") || "none"}.`);

  const missing = missingSecrets(profile);
  if (missing.length > 0) {
    fail(
      `${profile.label} still needs ${missing.map((m) => m.env).join(" and ")}.`,
      [
        ...missing.map((m) => `  ${m.env}: ${m.description}`),
        "",
        `Type them once: npm run hub -- credentials ${profile.id}`,
        "Or export them as environment variables, which win over a stored value.",
      ].join("\n"),
    );
  }

  const env = typeof args.flags.env === "string" ? args.flags.env : undefined;

  // --list answers "what could I read" without reading anything, which is the
  // same listing the web picker shows.
  if (args.flags.list === true) {
    const [environments, catalog] = await Promise.all([
      listEnvironments(profile),
      listAssets(profile, env),
    ]);
    if (environments.environments.length > 0 && !asJson(args.flags)) {
      out(
        environments.scoped
          ? "Environments (pass --env to choose one):"
          : profile.kind === "o11-service-studio"
            ? "Environment this Studio is signed in to (it reads the module you have open, so --env narrows nothing):"
            : "Environments on this connection (the tenant's indexes are tenant-wide, so --env narrows nothing):",
      );
      for (const option of environments.environments) {
        const label = option.portfolio ? `${option.name} (${option.portfolio})` : option.name;
        out(`  ${label}${option.isDefault ? "  ← used when none is named" : ""}`);
      }
      out();
    }
    if (!catalog) {
      return out(
        `${profile.label} has no listing to offer. Name the modules instead: ` +
          `--only Claims_CS,Claims_BL`,
      );
    }
    if (asJson(args.flags)) return out(JSON.stringify({ ...catalog, ...environments }, null, 2));
    for (const note of catalog.notes) out(note);
    for (const asset of catalog.assets) {
      out(`  ${asset.name.padEnd(32)} ${asset.kind ?? ""}${asset.description ? ` · ${asset.description}` : ""}`);
    }
    out();
    out(`Read some of them: npm run hub -- sync ${profile.id} --only ${catalog.assets[0]?.name ?? "AppName"}`);
    out("Add --no-deps to read only what you named, without the libraries it references.");
    return;
  }

  const mode = args.flags.full === true ? "replace" : "delta";
  const named = [args.flags.only, args.flags.include].find((value) => typeof value === "string");
  const include =
    typeof named === "string" ? named.split(",").map((name) => name.trim()).filter(Boolean) : undefined;
  const result = await syncProfile(profile, {
    include,
    includeMatch: args.flags.match === "substring" ? "substring" : "exact",
    environment: env,
    rememberEnvironment: Boolean(env),
    // Picking an app and getting it without its libraries is rarely what anyone
    // means, so references come along unless they are declined.
    withDependencies: (include?.length ?? 0) > 0 && args.flags["no-deps"] !== true,
    onProgress: (message) => process.stderr.write(`  ${message}\n`),
  });

  const db = openDb();
  const indexed = indexPortfolio(db, result.portfolio, mode);
  setActivePortfolio(db, result.portfolio.id);
  const analysis = analyzePortfolio(normalizePortfolio(result.portfolio));
  writeFindings(db, result.portfolio.id, analysis.findings);

  if (asJson(args.flags)) {
    return out(JSON.stringify({ ...indexed, notes: result.notes, warnings: result.warnings, findings: analysis.findings.length }, null, 2));
  }
  for (const note of result.notes) out(note);
  for (const warning of result.warnings) process.stderr.write(`warning: ${warning}\n`);
  out(
    `${indexed.inserted} new, ${indexed.updated} updated, ${indexed.unchanged} unchanged. ` +
      `${analysis.findings.length} findings. ${indexed.aiTokensUsed} tokens spent.`,
  );
}

function cmdAnalyze(args: Args): void {
  const db = openOrFail();
  const portfolio = requirePortfolio(db, args.flags.portfolio as string | undefined);
  const analysis = analyzePortfolio(portfolio);
  writeFindings(db, portfolio.id, analysis.findings);

  const category = args.flags.category as string | undefined;
  const severity = args.flags.severity as string | undefined;
  const moduleName = args.flags.module as string | undefined;
  const filtered = analysis.findings.filter(
    (f) =>
      (!category || f.category.toLowerCase() === category.toLowerCase()) &&
      (!severity || f.severity.toLowerCase() === severity.toLowerCase()) &&
      (!moduleName || f.module.toLowerCase() === moduleName.toLowerCase()),
  );

  if (asJson(args.flags)) {
    return out(JSON.stringify({ ...analysis, findings: filtered }, null, 2));
  }

  out(
    `${analysis.findings.length} finding(s) across ${analysis.modulesAnalyzed.length} module(s), ${analysis.aiTokensUsed} tokens.`,
  );
  out(
    Object.entries(analysis.bySeverity)
      .map(([k, v]) => `${k}: ${v}`)
      .join("   "),
  );
  out(
    Object.entries(analysis.byCategory)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `${k}: ${v}`)
      .join("   "),
  );
  out();
  for (const finding of filtered.slice(0, Number(args.flags.limit ?? 40))) {
    const where = [finding.module, finding.element, finding.node].filter(Boolean).join(" › ");
    out(`[${finding.severity}] ${finding.ruleId}  ${where}${finding.line ? ` (${finding.line})` : ""}`);
    out(`  ${finding.title}`);
    out(`  ${finding.detail}`);
    out(`  fix: ${finding.remediation}`);
    if (finding.snippet) out(`  code: ${finding.snippet}`);
    out();
  }
  if (filtered.length > Number(args.flags.limit ?? 40)) {
    out(`… ${filtered.length - Number(args.flags.limit ?? 40)} more. Narrow with --category, --severity or --module.`);
  }
}

function cmdInvestigate(args: Args): void {
  const issue = args.positional.join(" ").trim();
  if (!issue) {
    fail(
      'Describe the issue: npm run hub -- investigate "the claim list takes a minute to load"',
      "The investigator matches your words against every module in the cache; naming the screen, action or error text makes it much sharper.",
    );
  }

  const db = openOrFail();
  const portfolio = requirePortfolio(db, args.flags.portfolio as string | undefined);
  const hits = search(db, issue, { limit: 20 }).map((hit) => ({
    module: hit.module,
    element: hit.element ?? undefined,
    node: hit.node ?? undefined,
    line: hit.line ?? undefined,
    score: -hit.score,
    snippet: hit.excerpt,
  }));

  const result = investigate(portfolio, {
    issue,
    searchHits: hits,
    limit: Number(args.flags.limit ?? 5),
    scopeModules: typeof args.flags.module === "string" ? args.flags.module.split(",") : undefined,
  });

  if (asJson(args.flags)) return out(JSON.stringify(result, null, 2));

  out(`Issue       ${result.issue}`);
  out(`Symptom     ${result.symptomClasses.join(", ")}`);
  out(`Searched    ${result.scopeModules.join(", ")}`);
  if (result.entryPoints.length > 0) {
    out(`Entry       ${result.entryPoints.map((e) => `${e.module}.${e.element}`).join(", ")}`);
  }
  out(`Tokens      ${result.aiTokensUsed}`);
  out();

  for (const suspect of result.suspects) {
    const where = [suspect.module, suspect.element, suspect.node].filter(Boolean).join(" › ");
    out(`#${suspect.rank}  ${suspect.confidence}%  [${suspect.category}/${suspect.severity}]  ${where}${suspect.line ? ` (${suspect.line})` : ""}`);
    out(`    ${suspect.title}`);
    out(`    why: ${suspect.why}`);
    if (suspect.snippet) out(`    code: ${suspect.snippet}`);
    out(`    path: ${suspect.trace.map((h) => `${h.module}.${h.element}`).join(" → ")}`);
    for (const assumption of suspect.assumptions) out(`    assuming: ${assumption}`);
    for (const step of suspect.verify) out(`    check: ${step}`);
    out();
  }
  for (const note of result.notes) out(`note: ${note}`);
}

function cmdSearch(args: Args): void {
  const query = args.positional.join(" ");
  if (!query) fail('Give something to search for: npm run hub -- search "expand inline"');
  const db = openOrFail();
  const results = search(db, query, {
    limit: Number(args.flags.limit ?? 20),
    modules: typeof args.flags.module === "string" ? args.flags.module.split(",") : undefined,
  });
  if (asJson(args.flags)) return out(JSON.stringify(results, null, 2));
  if (results.length === 0) return out("Nothing matched.");
  for (const hit of results) {
    out(`${hit.title}${hit.line ? `  (${hit.line})` : ""}   [${hit.kind}]`);
    out(`  ${hit.excerpt.replace(/\s+/g, " ").trim()}`);
  }
}

function cmdEntityTouch(args: Args): void {
  const entity = args.positional[0];
  if (!entity) fail("Name an entity: npm run hub -- entity-touch Claim");
  const db = openOrFail();
  const rows = entityTouch(db, entity);
  if (asJson(args.flags)) return out(JSON.stringify(rows, null, 2));
  if (rows.length === 0) return out(`Nothing in the cache touches ${entity}.`);
  out(`${rows.length} place(s) touch ${entity}:`);
  for (const row of rows) {
    out(`  ${row.op.padEnd(6)} ${row.module} › ${row.element}${row.node ? ` › ${row.node}` : ""}${row.line ? ` (${row.line})` : ""}`);
  }
}

function cmdFindReferences(args: Args): void {
  const symbol = args.positional[0];
  if (!symbol) fail("Name an action, entity or screen: npm run hub -- find-references DeleteClaim");
  const db = openOrFail();
  const rows = findReferences(db, symbol);
  if (asJson(args.flags)) return out(JSON.stringify(rows, null, 2));
  if (rows.length === 0) return out(`No reference to ${symbol} in the cache.`);
  for (const row of rows) {
    out(`  ${row.kind.padEnd(10)} ${row.module} › ${row.element}${row.node ? ` › ${row.node}` : ""}  ${row.detail ?? ""}`);
  }
}

function cmdTrace(args: Args): void {
  const target = args.positional[0];
  if (!target) fail("Name what to trace: npm run hub -- trace Claims_CS.DeleteClaim");
  const db = openOrFail();
  const portfolio = requirePortfolio(db, args.flags.portfolio as string | undefined);
  const graph = buildGraph(normalizePortfolio(portfolio));

  const [maybeModule, maybeElement] = target.includes(".") ? target.split(".") : [undefined, target];
  const match = [...graph.elements.values()].find((element) =>
    maybeModule
      ? refKey(element.ref) === `${maybeModule}.${maybeElement}`.toLowerCase()
      : element.ref.element.toLowerCase() === target.toLowerCase(),
  );
  if (!match) fail(`${target} is not in the cache.`, "Try `find-references` to see what the hub knows by that name.");

  const paths = entryPaths(graph, match.ref, Number(args.flags.limit ?? 6));
  if (asJson(args.flags)) return out(JSON.stringify({ target: match.ref, paths }, null, 2));

  out(`${paths.length} path(s) reach ${match.ref.module}.${match.ref.element}:`);
  for (const [index, path] of paths.entries()) {
    out(`  ${index + 1}. ${path.hops.map((h) => `${h.module}.${h.element}${h.line ? `:${h.line}` : ""}`).join(" → ")}`);
  }

  const outgoing = graph.outgoing.get(refKey(match.ref)) ?? [];
  if (outgoing.length > 0) {
    out();
    out("From there it calls:");
    for (const edge of outgoing) {
      out(`  ${edge.to.module}.${edge.to.element}${edge.unresolved ? "  [not in the cache]" : ""}`);
    }
  }
}

function cmdGaps(args: Args): void {
  const db = openOrFail();
  const gaps = listExtractionGaps(db, args.flags.portfolio as string | undefined);
  if (asJson(args.flags)) return out(JSON.stringify(gaps, null, 2));
  if (gaps.length === 0) return out("Nothing was skipped: every module in the cache was read in full.");
  for (const gap of gaps) {
    out(`${gap.module} › ${gap.area}`);
    out(`  ${gap.reason}`);
    out(`  ${gap.remedy}`);
  }
  out();
  out("Also worth knowing which source each module came from:");
  for (const row of listSyncState(db, args.flags.portfolio as string | undefined)) {
    out(`  ${row.moduleName.padEnd(22)} ${row.sourceKind}${row.revision ? ` r${row.revision}` : ""}`);
  }
}

function cmdRules(args: Args): void {
  if (asJson(args.flags)) return out(JSON.stringify(RULE_CATALOG, null, 2));
  out(`${RULE_CATALOG.length} rules, all deterministic and local.`);
  for (const group of rulesByCategory()) {
    out();
    out(`${group.category} (${group.rules.length})`);
    for (const rule of group.rules) {
      out(`  ${rule.id.padEnd(8)} ${rule.severity.padEnd(8)} ${rule.title}${rule.platform ? `  [${rule.platform} only]` : ""}`);
    }
  }
}

function cmdConnect(args: Args): void {
  const kind = args.flags.kind as ConnectionProfile["kind"] | undefined;
  if (!kind || !CONNECTORS.some((c) => c.kind === kind)) {
    fail(
      "Pick a connector with --kind.",
      CONNECTORS.map((c) => `  ${c.kind}: ${c.label}`).join("\n"),
    );
  }

  const profile: ConnectionProfile = {
    id: (args.flags.id as string) ?? kind.replace(/^o11-/, ""),
    label: (args.flags.label as string) ?? kind,
    platform: kind.startsWith("odc") ? "ODC" : "O11",
    kind,
    portfolioId: (args.flags.portfolio as string) ?? (kind.startsWith("odc") ? "odc" : "o11"),
    // Service Studio is addressed by its endpoint, so a port or host typed for
    // that connector becomes one rather than an API host.
    host: kind === "o11-service-studio" ? undefined : normalizeHost(args.flags.host as string | undefined),
    mcpUrl:
      (args.flags["mcp-url"] as string | undefined) ??
      (kind === "o11-service-studio"
        ? studioUrlFrom(args.flags.host as string | undefined)
        : undefined),
    localPath: (args.flags.path as string | undefined) ?? undefined,
    environment: args.flags.environment as string | undefined,
    include: typeof args.flags.include === "string" ? args.flags.include.split(",") : undefined,
    createdAt: new Date().toISOString(),
  };

  upsertProfile(profile);
  const connector = CONNECTORS.find((c) => c.kind === kind);
  out(`Saved connection "${profile.id}" to ${path.join(hubDir(), "connections.json")}.`);
  out(`Reads: ${connector?.depth}`);
  if (connector?.signIn) {
    out();
    out(connector.signIn.summary);
    out();
    out(`Sign in once with: npm run hub -- signin ${profile.id}`);
  } else if (connector && connector.requiredSecrets.length > 0) {
    out();
    out("It needs these credentials:");
    for (const secret of connector.requiredSecrets) out(`  ${secret.env}: ${secret.description}`);
    out();
    out(`Type them once with: npm run hub -- credentials ${profile.id}`);
    out("Or export them as environment variables, which always win over a stored value.");
  }
  out();
  out(`Then: npm run hub -- sync ${profile.id}`);
}

/**
 * Browser sign-in, for the one connector that takes no credential.
 *
 * The hub listens on a loopback port of its own, which is the only kind of
 * callback the tenant's authorization server accepts, prints the login page to
 * open, and waits. Where no browser can reach this machine, `--paste` takes the
 * address the browser landed on instead.
 */
async function cmdSignIn(args: Args): Promise<void> {
  const id = args.positional[0];
  const profiles = loadProfiles().filter((profile) => connectorFor(profile.kind).signIn);
  if (!id) {
    fail(
      "Name the connection to sign in.",
      profiles.length > 0
        ? profiles.map((p) => `  ${p.id}: ${p.label} (${p.host ?? "no host"})`).join("\n")
        : "Make one first: hub connect --kind odc-mcp --host mytenant.outsystems.dev",
    );
  }
  const profile = loadProfiles().find((p) => p.id === id);
  if (!profile) fail(`No connection called ${id}.`);
  const connector = connectorFor(profile!.kind);
  if (!connector.signIn) {
    fail(
      `${connector.label} does not sign in through a browser.`,
      `It takes a credential instead: npm run hub -- credentials ${profile!.id}`,
    );
  }
  if (!profile!.host) fail(`${profile!.id} has no tenant host.`);

  if (args.flags.forget) {
    forgetSignIn(profile!.id);
    out(`Signed out of ${profile!.id} and dropped its tokens.`);
    return;
  }
  if (args.flags.status) {
    const status = signInStatus(profile!.id);
    out(
      status.signedIn
        ? `${profile!.id}: signed in to ${status.host} on ${status.signedInAt}${status.renewable ? ", renews itself" : ""}.`
        : `${profile!.id}: not signed in.`,
    );
    out(`Tokens: ${status.store}`);
    return;
  }

  const http = await import("node:http");
  const paste = args.flags.paste === true;

  // The listener comes up first, so the port in the callback is one that is
  // actually being watched.
  let settle: ((url: string | null) => void) | undefined;
  const landed = new Promise<string | null>((resolve) => {
    settle = resolve;
  });
  const server = paste
    ? undefined
    : http.createServer((request, response) => {
        const url = `http://127.0.0.1/${request.url ?? ""}`;
        const done = new URL(url).searchParams.has("code");
        response.writeHead(done ? 200 : 400, { "content-type": "text/plain; charset=utf-8" });
        response.end(
          done
            ? "Signed in. You can close this tab and go back to the terminal.\n"
            : "That address carries no sign-in code.\n",
        );
        if (done) settle?.(`http://127.0.0.1${request.url ?? ""}`);
      });

  const port = await new Promise<number>((resolve, reject) => {
    if (!server) {
      resolve(Number(args.flags.port ?? 4398));
      return;
    }
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(typeof address === "object" && address ? address.port : 4398);
    });
  });

  try {
    const started = await startSignIn({
      profileId: profile!.id,
      host: profile!.host!,
      redirectUri: loopbackRedirect(port),
    });

    out(`${connector.signIn!.summary}`);
    out();
    out("Open this in your browser and sign in as yourself:");
    out(`  ${started.authorizeUrl}`);
    out();

    if (args.flags.open !== false && !paste) {
      const { spawn } = await import("node:child_process");
      const opener =
        process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open";
      try {
        spawn(opener, [started.authorizeUrl], { stdio: "ignore", detached: true }).unref();
      } catch {
        /* no browser on this machine; the URL above is the fallback */
      }
    }

    const callback = paste
      ? await withPrompt(async (ask) =>
          (await ask("Paste the address the browser landed on: ")).trim(),
        )
      : await Promise.race([
          landed,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 5 * 60_000)),
        ]);

    if (!callback) {
      fail(
        paste ? "Nothing was pasted, so the sign-in was not finished." : "No sign-in arrived within five minutes.",
        paste
          ? `Run it again and paste the whole address, including the code: npm run hub -- signin ${profile!.id} --paste`
          : `If your browser is not on this machine, run it again with --paste: npm run hub -- signin ${profile!.id} --paste`,
      );
    }

    const signIn = await completeSignIn(profile!.id, callback!);
    out(`Signed in to ${signIn.host}.`);
    out(
      signIn.tokens.refreshToken
        ? "The hub keeps the refresh token locally and renews the access token itself, so this is the only sign-in."
        : "The tenant gave no refresh token, so the hub will ask again when this one lapses.",
    );
    out();
    out(`Then: npm run hub -- sync ${profile!.id}`);
  } finally {
    server?.close();
  }
}

/**
 * Asks for values one after another on a single reader. On a terminal the typing
 * is not echoed, the way a CLI asks for a password; on a pipe the lines are read
 * as they come, so a script can feed them in.
 */
async function withPrompt<T>(
  run: (ask: (question: string) => Promise<string>) => Promise<T>,
): Promise<T> {
  const interactive = process.stdin.isTTY === true;

  // On a pipe, readline emits every line as soon as the interface opens, so a
  // second sequential question would wait for input that has already gone by.
  // Reading the whole stream first keeps `hub credentials < answers.txt` working.
  if (!interactive) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
    const lines = Buffer.concat(chunks).toString("utf8").split(/\r?\n/);
    return run(async (question) => {
      process.stdout.write(`${question}\n`);
      return lines.shift() ?? "";
    });
  }

  const readline = await import("node:readline");
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  });

  const ask = (question: string) =>
    new Promise<string>((resolve) => {
      process.stdout.write(question);
      (rl as unknown as { _writeToOutput: (text: string) => void })._writeToOutput = () => {};
      rl.question("", (answer) => {
        process.stdout.write("\n");
        resolve(answer);
      });
    });

  try {
    return await run(ask);
  } finally {
    rl.close();
  }
}

/**
 * None of the OutSystems source-code APIs has an interactive sign-in, so this is
 * the CLI equivalent of a login: type each credential once and the hub keeps it
 * next to the cache, owner-only, for every later sync.
 */
async function cmdCredentials(args: Args): Promise<void> {
  const id = args.positional[0];
  const profiles = loadProfiles();
  if (!id) {
    fail(
      "Name the connection.",
      profiles.length > 0
        ? profiles.map((p) => `  ${p.id}: ${p.label}`).join("\n")
        : "There are no connections yet. Make one with `hub connect --kind odc --host mytenant.outsystems.dev`.",
    );
  }
  const profile = profiles.find((p) => p.id === id);
  if (!profile) fail(`No connection called ${id}.`);

  const connector = connectorFor(profile!.kind);
  if (args.flags.forget) {
    forgetSecrets(profile!.id);
    out(`Forgot the stored credentials for ${profile!.id}.`);
    return;
  }

  const sources = secretSources(profile!);
  if (connector.requiredSecrets.length === 0) {
    out(`${connector.label} needs no credential.`);
    if (connector.credentialHelp) out(connector.credentialHelp.summary);
    return;
  }

  if (args.flags.show) {
    for (const secret of sources) out(`  ${secret.env}: ${secret.source}`);
    out();
    out(`Stored credentials live in ${vaultLocation()}.`);
    return;
  }

  if (connector.credentialHelp) {
    out(connector.credentialHelp.summary);
    out();
    connector.credentialHelp.steps.forEach((step, index) => out(`  ${index + 1}. ${step}`));
    const url = connector.credentialHelp.url?.({ host: profile!.host });
    if (url) out(`  Open: ${url}`);
    out();
  }

  const typed = await withPrompt(async (ask) => {
    const answers: Record<string, string> = {};
    for (const secret of sources) {
      if (secret.source === "environment") {
        out(`${secret.env} is already set in the environment, so it is left alone.`);
        continue;
      }
      const suffix = secret.source === "stored" ? " [stored, Enter keeps it]" : "";
      const value = await ask(`${secret.env}${suffix}: `);
      if (value.trim().length > 0) answers[secret.env] = value;
    }
    return answers;
  });

  if (Object.keys(typed).length === 0) {
    out("Nothing changed.");
    return;
  }

  const stored = saveSecrets(profile!.id, typed);
  out(`Stored ${stored.join(", ")} in ${vaultLocation()} (owner-only).`);
  const stillMissing = missingSecrets(profile!);
  if (stillMissing.length > 0) {
    out(`Still needs ${stillMissing.map((s) => s.env).join(", ")}.`);
    return;
  }
  out(`Ready: npm run hub -- sync ${profile!.id}`);
}

/**
 * Takes imported modules back out of the cache. `--imported` removes everything
 * that came from a dropped file, which is how an import is undone.
 */
function cmdRemove(args: Args): void {
  const db = openOrFail();
  const portfolio = requirePortfolio(db, args.flags.portfolio as string | undefined);
  const importedSources = ["oml-binary", "package-zip", "outdoc-xml", "snapshot-json"];

  const targets = args.flags.imported
    ? portfolio.modules
        .filter((mod) => importedSources.includes(mod.sourceKind))
        .map((mod) => mod.name)
    : args.positional;

  if (targets.length === 0) {
    fail(
      args.flags.imported
        ? "Nothing in this portfolio came from a dropped file."
        : "Name the module(s) to remove, or pass --imported for every file import.",
      portfolio.modules
        .map((mod) => `  ${mod.name} (${mod.sourceKind})`)
        .join("\n"),
    );
  }

  const result = removeModules(db, portfolio.id, targets);
  if (result.notFound.length > 0) {
    out(`Not in the cache: ${result.notFound.join(", ")}.`);
  }
  if (result.removed.length === 0) {
    out("Nothing was removed.");
    return;
  }

  out(
    `Removed ${result.removed.join(", ")} with ${result.elementsRemoved} element(s) and ` +
      `${result.findingsRemoved} finding(s).`,
  );

  if (result.portfolioRemoved) {
    out(`That emptied portfolio ${portfolio.id}, so it is gone from the cache too.`);
    return;
  }

  const remaining = loadPortfolio(db, portfolio.id);
  if (remaining) {
    const analysis = analyzePortfolio(remaining);
    writeFindings(db, portfolio.id, analysis.findings);
    out(`Re-audited what is left: ${analysis.findings.length} finding(s), 0 AI tokens.`);
  }
}

/**
 * Empties the cache, all of it.
 *
 * `remove` takes modules out and leaves whatever else was cached, so the hub
 * still has something to show. This is the one that leaves nothing, and the demo
 * portfolio is not seeded again afterwards.
 */
function cmdClear(args: Args): void {
  const db = openDb();
  if (!args.flags.yes) {
    fail(
      "This empties the whole cache: every portfolio, module, finding, flow, entity and search row.",
      "Run it again with --yes once you are sure. `hub remove <module>` takes out one module instead, and `hub seed` puts the demo portfolio back.",
    );
  }

  const cleared = clearCache(db);
  if (asJson(args.flags)) return out(JSON.stringify({ cleared }, null, 2));
  out(
    `Cleared ${cleared.portfolios} portfolio(s): ${cleared.modules} modules, ${cleared.elements} ` +
      `elements, ${cleared.findings} findings and ${cleared.searchRows} search rows.`,
  );
  out("The cache is empty and stays that way. `hub seed` loads the demo portfolio again.");
}

function cmdExport(args: Args): void {
  const db = openOrFail();
  const portfolio = requirePortfolio(db, args.flags.portfolio as string | undefined);
  const file = (args.flags.out as string) ?? path.join(hubDir(), `${portfolio.id}-snapshot.json`);
  fs.writeFileSync(file, `${JSON.stringify({ portfolio }, null, 2)}\n`, "utf8");
  out(`Wrote ${portfolio.modules.length} module(s) to ${file}.`);
  out("That file is a complete, portable copy of the model: import it anywhere with `hub import`.");
}

function cmdPortfolios(args: Args): void {
  const db = openOrFail();
  const rows = listPortfolios(db);
  if (asJson(args.flags)) return out(JSON.stringify(rows, null, 2));
  const active = activePortfolioId(db);
  for (const row of rows) {
    out(
      `${row.id === active ? "*" : " "} ${row.id.padEnd(14)} ${row.name.padEnd(30)} ` +
        `${row.moduleCount} modules  ${row.syncedAt ?? ""}`,
    );
  }
  if (typeof args.flags.use === "string") {
    setActivePortfolio(db, args.flags.use);
    out(`Active portfolio is now ${args.flags.use}.`);
  }
}

function cmdHelp(): void {
  out("OML Trace Hub — zero-token OutSystems inspector for O11 and ODC");
  out();
  out("Reading the cache (all local, all free):");
  out('  status                          what the cache holds and what a prompt would have cost');
  out('  analyze [--category SQL]        run all 106 audit rules');
  out('  investigate "<issue>"           rank the likely causes of a bug report');
  out('  search "<text>"                 full-text search over logic, SQL, CSS and JavaScript');
  out("  entity-touch <Entity>           every read, create, update and delete of an entity");
  out("  find-references <Name>          callers, declarations and foreign keys");
  out("  trace <Module.Element>          the paths that reach an element");
  out("  gaps                            what could not be read, and how to fix that");
  out("  rules                           the rule catalog");
  out("  portfolios [--use <id>]         switch between caches");
  out();
  out("Filling the cache:");
  out("  seed                            load the demo portfolio");
  out("  inspect <file>                  what a file is and why, without importing it");
  out("  probe <file> [--carve dir]      pull an unreadable container apart (Python)");
  out("  import <file>... [--platform ODC] [--environment QA]");
  out("                                  .oml, .oap, .osp, .zip, model XML or snapshot JSON");
  out("  connect --kind <connector>      save a connection");
  out("    --path <folder>               for odc-studio: a folder to read instead of");
  out("                                  ODC Studio's own");
  out("  signin <connection>             sign in through the browser; no key or secret");
  out("                                  (--paste when the browser is on another machine)");
  out("  credentials <connection>        type its credentials once (--show, --forget)");
  out("  sync [<connection>] [--full]    read an environment; delta by default");
  out("    --list                        list what it holds without reading any of it");
  out("    --only A,B [--no-deps]        read only these, plus what they reference");
  out("    --match substring             treat --only as prefixes, not exact names");
  out("    --env <name>                  which environment to read (see --list)");
  out("  tools <connection>              what an MCP connection offers: a tenant's");
  out("                                  lookups, or Service Studio's reads and");
  out("                                  the modules it has open");
  out("  remove <module>... | --imported  take modules and their findings back out");
  out("  clear --yes                     empty the whole cache, every portfolio of it");
  out("  export [--out file.json]        write the whole model out as a snapshot");
  out();
  out("Add --json to any read command to get machine-readable output.");
}

/* ------------------------------------------------------------------ main */

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  try {
    switch (args.command) {
      case "status":
      case "overview":
        cmdStatus(args);
        break;
      case "seed":
        cmdSeed(args);
        break;
      case "inspect":
        cmdInspect(args);
        break;
      case "probe":
        cmdProbe(args);
        break;
      case "import":
        cmdImport(args);
        break;
      case "sync":
        await cmdSync(args);
        break;
      case "tools":
        await cmdTools(args);
        break;
      case "connect":
        cmdConnect(args);
        break;
      case "credentials":
        await cmdCredentials(args);
        break;
      case "signin":
      case "login":
        await cmdSignIn(args);
        break;
      case "analyze":
      case "audit":
        cmdAnalyze(args);
        break;
      case "investigate":
      case "why":
        cmdInvestigate(args);
        break;
      case "search":
        cmdSearch(args);
        break;
      case "entity-touch":
        cmdEntityTouch(args);
        break;
      case "find-references":
      case "refs":
        cmdFindReferences(args);
        break;
      case "trace":
        cmdTrace(args);
        break;
      case "gaps":
        cmdGaps(args);
        break;
      case "rules":
        cmdRules(args);
        break;
      case "portfolios":
        cmdPortfolios(args);
        break;
      case "remove":
      case "forget":
        cmdRemove(args);
        break;
      case "clear":
      case "reset":
        cmdClear(args);
        break;
      case "export":
        cmdExport(args);
        break;
      default:
        cmdHelp();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const hint = (error as { hint?: string }).hint;
    process.stderr.write(`${message}\n`);
    if (hint) process.stderr.write(`${hint}\n`);
    process.exitCode = 1;
  } finally {
    closeDb();
  }
}

void main();

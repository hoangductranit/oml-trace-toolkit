#!/usr/bin/env node
// Consistency checks for the outsystems-user-story-implementation skill (Node.js 16+, no packages).
//   node scripts/check_skill.mjs
// Companion rule IDs (ARC-, BLG-, FET-, FRM-, PDS-...) are verified against sibling skill folders when they sit
// next to this one (../outsystems-architecture etc.); otherwise they are reported as unverified warnings.
// Client/project names that must never appear are read from a git-ignored `.private-names` file or the
// PRIVATE_NAMES env var (comma separated).
// Exit code: 0 = all checks pass, 1 = at least one error.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const errors = [];
const warnings = [];
const read = (p) => readFileSync(join(ROOT, p), "utf8");

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if ([".git", "node_modules", ".private-names"].includes(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(relative(ROOT, full).split(sep).join("/"));
  }
  return out;
}
const files = walk(ROOT);
const textFiles = files.filter((f) => /\.(md|mdc|mjs|json|yml|txt)$/.test(f) || !f.includes("."));

// 1. SKILL.md frontmatter and size
const skill = read("SKILL.md").replace(/\r\n/g, "\n");
const fm = skill.match(/^---\n([\s\S]*?)\n---/);
if (!fm) errors.push("SKILL.md: missing YAML frontmatter");
else {
  const get = (k) => (fm[1].match(new RegExp(`^${k}:\\s*(.*)$`, "m")) || [])[1];
  const name = get("name"), desc = get("description"), lic = get("license");
  const version = (fm[1].match(/^\s+version:\s*(\S+)/m) || [])[1];
  if (!name || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name.length > 64) errors.push(`SKILL.md: invalid name '${name}'`);
  if (!desc) errors.push("SKILL.md: missing description");
  else if (desc.length > 1024) errors.push(`SKILL.md: description is ${desc.length} chars (max 1024)`);
  if (!lic) warnings.push("SKILL.md: no license field");
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) errors.push(`SKILL.md: metadata.version '${version}' is not semver`);
  else {
    if (!existsSync(join(ROOT, "CHANGELOG.md")) || !read("CHANGELOG.md").includes(`## ${version}`)) errors.push(`CHANGELOG.md: no entry for version ${version}`);
    if (existsSync(join(ROOT, "package.json")) && JSON.parse(read("package.json")).version !== version) errors.push("package.json: version differs from SKILL.md");
  }
}
const skillLines = skill.split("\n").length;
if (skillLines > 500) errors.push(`SKILL.md: ${skillLines} lines (max 500)`);
else if (skillLines > 300) warnings.push(`SKILL.md: ${skillLines} lines (aim for < 300)`);

// 2. Referenced paths exist (paths that belong to companion skills are written "… there" and skipped)
const pathRe = /\b((?:references|templates|scripts|adapters|evals|examples)\/[A-Za-z0-9_./-]+\.(?:md|mjs|json|mdc))\b(?!` there)/g;
for (const f of files.filter((x) => /\.(md|mdc)$/.test(x))) {
  for (const m of read(f).matchAll(pathRe)) {
    const p = m[1];
    if (p.includes("*") || p.includes("<")) continue;
    if (!existsSync(join(ROOT, p))) errors.push(`${f}: references missing file ${p}`);
  }
}

// 3. Own rule IDs defined once; lessons defined once; every cited own ID known
const checklist = read("references/review-checklist.md");
const defined = [...checklist.matchAll(/^\| ([A-Z]+-\d+) \|/gm)].map((m) => m[1]);
const dup = defined.filter((id, i) => defined.indexOf(id) !== i);
if (dup.length) errors.push(`review-checklist.md: duplicate rule IDs ${[...new Set(dup)].join(", ")}`);
const lessons = [...read("references/lessons-learned.md").matchAll(/\*\*(RLL-\d+)\b/g)].map((m) => m[1]);
const dupL = lessons.filter((id, i) => lessons.indexOf(id) !== i);
if (dupL.length) errors.push(`lessons-learned.md: duplicate lesson IDs ${[...new Set(dupL)].join(", ")}`);
const own = new Set([...defined, ...lessons]);
const OWN_PREFIX = /^(RQA|RQV|RQC|RQP|RQI|RQT|RQD|RQE|RLL)-/;

// Companion IDs from sibling skill folders
const SIBLINGS = ["outsystems-brd-analysis", "outsystems-architecture", "outsystems-backend-conventions", "outsystems-frontend-conventions", "outsystems-live-style-guide", "outsystems-bpt", "outsystems-cmf"];
const companion = new Set();
const companionPrefixes = new Set();
let siblingsFound = 0;
for (const s of SIBLINGS) {
  const dir = join(ROOT, "..", s, "references");
  if (!existsSync(dir)) continue;
  siblingsFound++;
  for (const n of readdirSync(dir).filter((x) => x.endsWith(".md"))) {
    const t = readFileSync(join(dir, n), "utf8");
    for (const m of t.matchAll(/^\| ([A-Z]+-\d+) \|/gm)) { companion.add(m[1]); companionPrefixes.add(m[1].split("-")[0]); }
    for (const m of t.matchAll(/\*\*([A-Z]{2,4}-\d+)\b/g)) { companion.add(m[1]); companionPrefixes.add(m[1].split("-")[0]); }
  }
}
const COMPANION_PREFIX = /^(ARC|HSE|DAT|INT|UI|PERF|SEC|AUD|MNT|OPS|TST|BNM|BLG|BTX|BDA|BIN|BER|BAS|BPF|BSC|BCF|BLL|NAM|STR|BLK|NAV|LCY|FET|STA|CLG|VAL|ERR|JSC|FSC|FPF|MOB|LOC|VER|FLL|TOK|THM|LAY|RSP|CMP|FRM|LST|FDB|TXT|GOV|PRF|PNM|PAR|PDS|PHA|PAA|PEX|PSC|PLT|POP|PVR|CAR|CDF|CST|CAC|CSC|CSL|CUI|COP|CLL|BRI|BRX|BRQ|BRC|BRS|BRM|BRT|BRR|BRL)-/;
const idRe = /\b([A-Z]{2,4})-(\d{2})\b/g;
const unverified = new Set();
for (const f of files.filter((x) => /\.(md|mdc|mjs|json)$/.test(x) && !x.startsWith(".github/") && !x.startsWith("scripts/") && !x.startsWith("examples/") && !x.startsWith("templates/traceability"))) {
  for (const m of read(f).matchAll(idRe)) {
    const id = m[0];
    if (OWN_PREFIX.test(id)) { if (!own.has(id)) errors.push(`${f}: cites undefined rule ${id}`); continue; }
    if (!COMPANION_PREFIX.test(id)) continue; // story IDs, AC IDs, notification IDs etc.
    if (siblingsFound && companionPrefixes.has(m[1])) { if (!companion.has(id)) errors.push(`${f}: cites unknown companion rule ${id}`); }
    else unverified.add(id);
  }
}
if (unverified.size) warnings.push(`companion rule IDs not verified (sibling skills not found next to this one): ${[...unverified].sort().join(", ")}`);

// 4. Every own rule is used somewhere outside the checklist (dead rules are a smell)
const corpus = files.filter((x) => /\.(md|mdc|mjs)$/.test(x) && x !== "references/review-checklist.md").map(read).join("\n");
for (const id of defined) if (!corpus.includes(id)) warnings.push(`rule ${id} is defined but never cited`);

// 5. Adapters carry the core-rules block markers
for (const a of ["adapters/AGENTS.md", "adapters/copilot-instructions.md", "adapters/cursor/outsystems-user-story-implementation.mdc"]) {
  if (!existsSync(join(ROOT, a))) { errors.push(`${a}: missing`); continue; }
  const t = read(a);
  if (!t.includes("BEGIN core rules") || !t.includes("END core rules")) errors.push(`${a}: missing BEGIN/END core rules markers`);
}

// 6. JSON files parse
for (const f of files.filter((x) => x.endsWith(".json"))) {
  try { JSON.parse(read(f)); } catch (e) { errors.push(`${f}: invalid JSON (${e.message})`); }
}

// 7. Privacy / secret hygiene
const privateNames = (process.env.PRIVATE_NAMES || (existsSync(join(ROOT, ".private-names")) ? readFileSync(join(ROOT, ".private-names"), "utf8") : ""))
  .split(/[\n,]/).map((s) => s.trim()).filter((s) => s && !s.startsWith("#"));
const secretRes = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
  [/\b(?:api[_-]?key|secret|password|token)\s*[:=]\s*["']?[A-Za-z0-9+/_-]{16,}/i, "credential-like assignment"],
  [/\b[A-Za-z0-9._%+-]+@(?!example\.(?:com|org)\b|noreply\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/, "e-mail address"],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/, "IP address"],
  [/\b05\d{8}\b|\b9715\d{8}\b/, "phone number"],
  [/\b784\d{12}\b/, "national ID number"],
];
for (const f of textFiles) {
  if (f === "scripts/check_skill.mjs") continue;
  const fixture = f === "scripts/examples/story-pii.md"; // deliberate fictional personal data for the linter test
  read(f).split("\n").forEach((line, i) => {
    for (const [re, what] of secretRes) {
      if (fixture && /e-mail|phone|national ID/.test(what)) continue;
      if (!re.test(line)) continue;
      if (what === "IP address" && /\b127\.0\.0\.1\b|\b0\.0\.0\.0\b/.test(line)) continue;
      errors.push(`${f}:${i + 1}: possible ${what}`);
    }
    for (const n of privateNames) {
      if (new RegExp(`(^|[^A-Za-z])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z]|$)`, "i").test(line)) errors.push(`${f}:${i + 1}: private name '${n}'`);
    }
  });
}
if (!privateNames.length) warnings.push("no .private-names list or PRIVATE_NAMES set: client-name scan skipped");

for (const w of warnings) console.log(`warning: ${w}`);
for (const e of errors) console.log(`error:   ${e}`);
console.log(errors.length ? `FAILED: ${errors.length} error(s)` : `OK: ${files.length} files checked, ${defined.length} rule IDs, ${lessons.length} lessons, ${siblingsFound} companion skills cross-checked`);
process.exit(errors.length ? 1 : 0);

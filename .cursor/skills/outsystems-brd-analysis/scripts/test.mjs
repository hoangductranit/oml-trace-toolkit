#!/usr/bin/env node
// Regression tests for scan-brd.mjs and check-traceability.mjs (Node.js 16+, no packages).
//   node scripts/test.mjs
import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const DIR = fileURLToPath(new URL(".", import.meta.url));
const ex = (p) => join(DIR, "examples", p);
let failed = 0;

function run(script, argv) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [join(DIR, script), ...argv, "--json"], { encoding: "utf8", timeout: 10000 });
  return { code: r.status, out: r.stdout ? JSON.parse(r.stdout) : null, ms: Date.now() - t0 };
}
function expect(name, cond, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  " + detail}`);
  if (!cond) failed++;
}
const rules = (out, level) => [...new Set(out.findings.filter((f) => !level || f.level === level).map((f) => f.rule))].sort();
const same = (a, b) => JSON.stringify(a) === JSON.stringify([...b].sort());

// ---- scan-brd ----
let r = run("scan-brd.mjs", [ex("brd-good.md")]);
expect("brd-good: no findings, exit 0", r.code === 0 && r.out.findings.length === 0, JSON.stringify(r.out && r.out.findings));

r = run("scan-brd.mjs", [ex("brd-bad.md")]);
expect("brd-bad: exit 1", r.code === 1);
expect("brd-bad: error rules", same(rules(r.out, "error"), ["BRI-01", "BRQ-05"]), rules(r.out, "error").join(","));
expect("brd-bad: warning rules", same(rules(r.out, "warning"), ["BRQ-02", "BRQ-04", "BRQ-05", "BRQ-06", "BRQ-08", "BRQ-09", "BRQ-12", "BRQ-15", "BRQ-16"]), rules(r.out, "warning").join(","));
expect("brd-bad: info rules (weak modality, negative statement, UI mechanics)", same(rules(r.out, "info"), ["BRQ-13", "BRQ-15", "BRS-10"]), rules(r.out, "info").join(","));
const msgs = r.out.findings.map((f) => f.message).join("\n");
expect("brd-bad: duplicate AC02 inside a story", /Duplicate acceptance criterion AC02/.test(msgs));
expect("brd-bad: AC numbering collision across stories", /continues another story's numbering/.test(msgs));
expect("brd-bad: missing Permission List section", /Permission List section/.test(msgs));
expect("brd-bad: dangling NTF-SUP-009", /NTF-SUP-009 is referenced/.test(msgs));
expect("brd-bad: table numbering gap", /jumps from 1 to 3/.test(msgs));
expect("brd-bad: status drift info/information", /Returned for More Information/.test(msgs));
for (const [name, re] of [["loophole", /Loophole "Where possible"/], ["comparative", /Comparative "faster"/], ["weak phrase", /Weak phrase "be able to"/],
  ["open-ended term", /Open-ended term "shall support"/], ["vague pronoun", /Vague pronoun "It shall"/], ["negative statement", /Negative statement "shall not"/],
  ["compound requirement", /Compound requirement/], ["UI mechanics in a step", /UI mechanics in a scenario step/]]) {
  expect(`brd-bad: detects ${name}`, re.test(msgs));
}
// "Effective Date" is a field name, not a weak phrase
const tmp0 = mkdtempSync(join(tmpdir(), "scanbrd-"));
try {
  writeFileSync(join(tmp0, "fields.md"), "Display the Effective Date and the Effective From date.\n");
  r = run("scan-brd.mjs", [join(tmp0, "fields.md")]);
  expect("field names like 'Effective Date' are not flagged", r.out.findings.length === 0, JSON.stringify(r.out.findings));
} finally { rmSync(tmp0, { recursive: true, force: true }); }

r = run("scan-brd.mjs", [ex("brd-bad.md"), "--no-info"]);
expect("--no-info drops info findings", r.out.findings.every((f) => f.level !== "info"));

// performance guard: divider lines must not trigger catastrophic backtracking
const tmp = mkdtempSync(join(tmpdir(), "scanbrd-"));
try {
  const big = Array.from({ length: 400 }, (_, i) => (i % 5 === 0 ? "_".repeat(60) : `Line ${i} as described.`)).join("\n");
  writeFileSync(join(tmp, "dividers.txt"), big);
  r = run("scan-brd.mjs", [join(tmp, "dividers.txt")]);
  expect("divider-heavy text scans quickly", r.code === 0 && r.ms < 5000, `exit ${r.code}, ${r.ms} ms`);
  writeFileSync(join(tmp, "terms.txt"), "Pending Director Approval\nApproved\n");
  r = run("scan-brd.mjs", [ex("brd-good.md"), "--glossary", join(tmp, "terms.txt")]);
  expect("--glossary: known statuses produce no findings", r.code === 0 && r.out.findings.length === 0, JSON.stringify(r.out && r.out.findings));
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

// ---- check-traceability ----
r = run("check-traceability.mjs", [ex("register-good.json")]);
expect("register-good: no findings, exit 0", r.code === 0 && r.out.findings.length === 0, JSON.stringify(r.out && r.out.findings));
expect("register-good: counts one open Blocker", r.out.summary.openBlockers === 1);

r = run("check-traceability.mjs", [ex("register-bad.json")]);
expect("register-bad: exit 1", r.code === 1);
expect("register-bad: error rules", same(rules(r.out, "error"), ["BRC-01", "BRC-02", "BRC-04", "BRR-01", "BRS-04", "BRS-06", "BRT-01", "BRX-11"]), rules(r.out, "error").join(","));
expect("register-bad: warning rules", same(rules(r.out, "warning"), ["BRI-08", "BRM-01", "BRS-02", "BRS-04", "BRS-08", "BRS-09", "BRT-01", "BRX-01"]), rules(r.out, "warning").join(","));

const edge = spawnSync(process.execPath, [join(DIR, "test_traceability.mjs")], { encoding: "utf8" });
process.stdout.write(edge.stdout || "");
process.stderr.write(edge.stderr || "");
if (edge.status !== 0) failed++;

console.log(failed ? `\n${failed} test(s) failed` : "\nall tests passed");
process.exit(failed ? 1 : 0);

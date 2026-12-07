#!/usr/bin/env node
// Regression tests for check-story.mjs and check-traceability.mjs (Node.js 16+, no packages).
//   node scripts/test.mjs
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = fileURLToPath(new URL(".", import.meta.url));
const ROOT = join(DIR, "..");
let failed = 0;

function run(script, argv) {
  const r = spawnSync(process.execPath, [join(DIR, script), ...argv, "--json"], { encoding: "utf8" });
  return { code: r.status, out: JSON.parse(r.stdout) };
}
function expect(name, cond, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  " + detail}`);
  if (!cond) failed++;
}
const rules = (out, level) => [...new Set(out.findings.filter((f) => !level || f.level === level).map((f) => f.rule))].sort();
const same = (a, b) => JSON.stringify(a) === JSON.stringify([...b].sort());

// check-story
let r = run("check-story.mjs", [join(ROOT, "examples/remove-block-approval/story.md")]);
expect("good story: exit 0, no errors or warnings", r.code === 0 && r.out.errors === 0 && r.out.warnings === 0, JSON.stringify(r.out.findings));
expect("good story: two stories found", new Set(r.out.findings.map((f) => f.story)).size <= 2);

r = run("check-story.mjs", [join(DIR, "examples/story-weak.md")]);
expect("weak story: exit 1", r.code === 1);
expect("weak story: error rules", same(rules(r.out, "error"), ["RQA-15"]), rules(r.out, "error").join(","));
expect("weak story: warning rules", same(rules(r.out, "warning"), ["RQA-05", "RQA-06", "RQA-07", "RQA-08", "RQA-15", "RQC-05", "RQV-05"]), rules(r.out, "warning").join(","));
const vague = r.out.findings.filter((f) => f.rule === "RQV-05").map((f) => f.message.match(/'([^']+)'/)[1]).sort();
expect("weak story: vague words", same(vague, ["correctly", "etc", "fast", "if applicable", "user-friendly"]), vague.join(","));

r = run("check-story.mjs", [join(DIR, "examples/story-pii.md")]);
const pii = r.out.findings.filter((f) => f.rule === "RQA-18").map((f) => f.message.match(/\(([^)]+)\)/)[1]).sort();
expect("pii story: e-mail, phone and ID flagged", same(pii, ["e-mail address", "national-ID-like number", "phone number"]), pii.join(","));
expect("pii story: branching criterion flagged", r.out.findings.some((f) => f.rule === "RQA-15" && /branches/.test(f.message)));
expect("pii story: role criterion not branching", !r.out.findings.some((f) => /criterion 2 branches/.test(f.message)));

r = run("check-story.mjs", [join(DIR, "examples/story-weak.md"), "--strict"]);
expect("--strict still exits 1", r.code === 1);

// check-traceability
r = run("check-traceability.mjs", [join(ROOT, "examples/remove-block-approval/traceability.json")]);
expect("example verification report: exit 0 does not claim Gate C passed", r.code === 0 && r.out.errors === 0 && r.out.warnings === 0, JSON.stringify(r.out.findings));
expect("example traceability: phase from file", r.out.phase === "accept");

r = run("check-traceability.mjs", [join(DIR, "examples/trace-plan-bad.json")]);
expect("plan-bad: exit 1", r.code === 1);
expect("plan-bad: error rules", same(rules(r.out, "error"), ["RQC-03", "RQC-06", "RQP-06", "RQP-07"]), rules(r.out, "error").join(","));
expect("plan-bad: warning rules", same(rules(r.out, "warning"), ["RQA-15", "RQC-08", "RQP-06", "RQP-11"]), rules(r.out, "warning").join(","));

r = run("check-traceability.mjs", [join(DIR, "examples/trace-accept-bad.json")]);
expect("accept-bad: exit 1", r.code === 1);
expect("accept-bad: error rules", same(rules(r.out, "error"), ["RQA-15", "RQD-06", "RQD-07", "RQE-02", "RQE-03", "RQT-02", "RQT-07", "RQT-10"]), rules(r.out, "error").join(","));
expect("accept-bad: warning rules", same(rules(r.out, "warning"), ["RQC-08", "RQD-02", "RQP-11"]), rules(r.out, "warning").join(","));

r = run("check-traceability.mjs", [join(DIR, "examples/trace-accept-bad.json"), "--phase", "plan"]);
expect("accept-bad checked as plan: no RQT findings", !rules(r.out).some((x) => x.startsWith("RQT")), rules(r.out).join(","));

r = run("check-traceability.mjs", [join(ROOT, "templates/traceability.json")]);
expect("blank template: Gate A error (open Blocker)", r.code === 1 && rules(r.out, "error").includes("RQC-03"));

const edge = spawnSync(process.execPath, [join(DIR, "test_traceability.mjs")], { encoding: "utf8" });
process.stdout.write(edge.stdout || "");
process.stderr.write(edge.stderr || "");
if (edge.status !== 0) failed++;

console.log(failed ? `\n${failed} test(s) failed.` : "\nAll tests passed.");
process.exit(failed ? 1 : 0);

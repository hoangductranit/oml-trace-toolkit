#!/usr/bin/env node
// Checks a story traceability file (see templates/traceability.json) for one phase (Node.js 16+, no packages).
//   node scripts/check-traceability.mjs <traceability.json> [--phase plan|build|accept] [--json]
// The phase defaults to the file's "phase" field, else "plan". Later phases include the earlier checks.
// Exit code: 0 = no errors, 1 = errors, 2 = usage or parse error.
import { readFileSync, existsSync } from "node:fs";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const file = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--phase");
if (!file || !existsSync(file)) {
  console.error("usage: node scripts/check-traceability.mjs <traceability.json> [--phase plan|build|accept] [--json]");
  process.exit(2);
}
let data;
try { data = JSON.parse(readFileSync(file, "utf8")); } catch (e) { console.error(`cannot parse ${file}: ${e.message}`); process.exit(2); }

// Validate the data shape before traversing it; malformed input is not an empty review.
const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v) => typeof v === "string" && v.trim().length > 0;
const shapeErrors = [];
const array = (o, key, path, records = true) => {
  if (o[key] === undefined) return [];
  if (!Array.isArray(o[key])) { shapeErrors.push(`${path}.${key} must be an array`); return []; }
  o[key].forEach((v, i) => {
    if (records ? !object(v) : !text(v)) shapeErrors.push(`${path}.${key}[${i}] must be ${records ? "an object" : "a nonempty string"}`);
  });
  return o[key].filter(records ? object : text);
};
if (!object(data)) shapeErrors.push("root must be an object");
else {
  for (const key of ["stories", "tasks", "tests", "questions"]) {
    const rows = array(data, key, "root");
    for (const row of rows) {
      for (const field of ["id", "status", "severity", "answer", "decision", "evidence", "result"]) {
        if (row[field] !== undefined && row[field] !== null && typeof row[field] !== "string") shapeErrors.push(`${key}.${field} must be a string`);
      }
      for (const field of ["tasks", "tests", "dependsOn", "affects"]) array(row, field, key, false);
      if (key === "stories") {
        for (const ac of array(row, "acceptanceCriteria", key)) {
          for (const field of ["tasks", "tests"]) array(ac, field, "criterion", false);
          for (const field of ["id", "status", "result", "evidence", "decision"]) {
            if (ac[field] !== undefined && ac[field] !== null && typeof ac[field] !== "string") shapeErrors.push(`criterion.${field} must be a string`);
          }
        }
      }
    }
  }
  if (data.gates !== undefined) {
    if (!object(data.gates)) shapeErrors.push("gates must be an object");
    else for (const [key, gate] of Object.entries(data.gates)) {
      if (!object(gate) || typeof gate.passed !== "boolean") shapeErrors.push(`gates.${key}.passed must be a boolean`);
    }
  }
  if (data.dod !== undefined && !object(data.dod)) shapeErrors.push("dod must be an object");
  if (data.manualSteps !== undefined && !Array.isArray(data.manualSteps)) shapeErrors.push("manualSteps must be an array");
}
if (shapeErrors.length) { console.error(shapeErrors.join("\n")); process.exit(2); }

const pIdx = args.indexOf("--phase");
const phase = (pIdx >= 0 ? args[pIdx + 1] : data.phase) || "plan";
const ORDER = { plan: 1, build: 2, accept: 3 };
if (!Object.prototype.hasOwnProperty.call(ORDER, phase)) { console.error(`unknown phase '${phase}'`); process.exit(2); }
const atLeast = (p) => ORDER[phase] >= ORDER[p];

const findings = [];
const add = (level, rule, where, message) => findings.push({ level, rule, where, message });

const stories = data.stories || [];
for (const key of ["stories", "tasks", "tests", "questions"]) {
  const seen = new Set();
  for (const item of data[key] || []) {
    if (!text(item.id) || seen.has(item.id)) add("error", "RQE-01", key, "missing or duplicate ID");
    seen.add(item.id);
  }
}
for (const story of stories) {
  const ids = new Set();
  for (const ac of story.acceptanceCriteria || []) {
    if (!text(ac.id) || ids.has(ac.id)) add("error", "RQE-01", story.id, "missing or duplicate criterion ID within story");
    ids.add(ac.id);
    if (ac.status && !["Given", "Proposed", "Confirmed", "Dropped"].includes(ac.status)) add("error", "RQE-01", ac.id, "unknown criterion status");
    if ((ac.status === "Dropped" || ac.result === "Changed") && !text(ac.decision)) add("error", "RQE-04", ac.id, "scope change requires a decision reference");
  }
}
const tasks = new Map((data.tasks || []).map((t) => [t.id, t]));
const tests = new Map((data.tests || []).map((t) => [t.id, t]));
const questions = data.questions || [];
const gates = data.gates || {};
const RESULTS = ["Pass", "Fail", "Blocked", "Not tested", "Changed"];
const LAYERS = ["CS", "BL", "IS", "CW", "FE", "Sync", "API", "BPT", "X"];

if (!stories.length) add("error", "RQP-07", file, "no stories");

// Gate A — clarification
for (const q of questions) {
  if (q.status && !["open", "answered", "assumed"].includes(q.status)) add("error", "RQE-01", q.id, "unknown question status");
  if (!["Blocker", "Major", "Minor"].includes(q.severity)) add("error", "RQE-01", q.id, "unknown question severity");
  if (q.status === "answered" && !text(q.answer)) add("error", "RQE-04", q.id, "answered question has no answer");
  const open = !q.status || q.status === "open";
  if (open && q.severity === "Blocker") add("error", "RQC-03", q.id, "open Blocker question");
  if (open && q.severity === "Major") add("error", "RQC-03", q.id, "open Major question with no accepted assumption");
  if (q.status === "assumed" && q.severity !== "Minor") {
    if (!q.assumptionAcceptedBy) add("error", "RQC-06", q.id, `${q.severity} item covered by an assumption nobody accepted`);
  }
  if (q.status === "assumed" && q.severity === "Minor" && !q.assumptionAcceptedBy)
    add("warning", "RQC-06", q.id, "assumption not yet shown to / accepted by the user");
  if ((q.status === "answered" || q.status === "assumed") && !q.answer) add("warning", "RQC-07", q.id, "closed without a recorded answer");
}
if (!gates.A || !gates.A.passed) add("error", "RQC-03", "gates.A", "Gate A (clarified) not passed");

// Tasks
for (const t of tasks.values()) {
  if (!t.layer || !LAYERS.includes(t.layer)) add("warning", "RQP-06", t.id, `layer '${t.layer}' should be one of ${LAYERS.join(", ")}`);
  if (!t.module) add("warning", "RQP-06", t.id, "no module");
  if (!t.doneCheck) add("warning", "RQP-06", t.id, "no done check");
  for (const d of t.dependsOn || []) if (!tasks.has(d)) add("error", "RQP-06", t.id, `depends on unknown task ${d}`);
}

// Cycles prevent a dependency-ordered plan from being executable.
const visited = new Set(), active = new Set();
function visit(id) {
  if (active.has(id)) { add("error", "RQE-01", id, "cyclic task dependency"); return; }
  if (visited.has(id) || !tasks.has(id)) return;
  active.add(id);
  for (const dep of tasks.get(id).dependsOn || []) visit(dep);
  active.delete(id); visited.add(id);
}
for (const id of tasks.keys()) visit(id);

// Tests: level and automation decision (RQP-11)
const LEVELS = ["component", "api", "ui", "manual", "nfr"];
for (const t of tests.values()) {
  if (t.result && !RESULTS.includes(t.result)) add("error", "RQE-01", t.id, "unknown test result");
  if (!t.level) add("warning", "RQP-11", t.id, `no test level (${LEVELS.join(", ")})`);
  else if (!LEVELS.includes(t.level)) add("warning", "RQP-11", t.id, `unknown level '${t.level}'`);
  if (typeof t.automated !== "boolean") add("info", "RQP-11", t.id, "no automation decision (automated: true/false)");
}
if (!data.specPack) add("info", "RQP-10", file, "no specPack folder recorded: where do the analysis artifacts live?");

// ACs → tasks/tests
const usedTasks = new Set();
for (const s of stories) {
  const acs = s.acceptanceCriteria || [];
  if (!s.priority) add("warning", "RQC-08", s.id, "story has no priority (Definition of Ready)");
  if (!acs.length) add("error", "RQA-15", s.id, "story has no acceptance criteria");
  for (const ac of acs) {
    const where = `${s.id} ${ac.id}`;
    if (ac.status === "Dropped") continue;
    if (ac.status === "Proposed") add(atLeast("build") ? "error" : "warning", "RQA-15", where, "proposed criterion not confirmed by the user");
    if (!/\bgiven\b/i.test(ac.text || "") || !/\bthen\b/i.test(ac.text || "")) add("warning", "RQA-15", where, "criterion text is not Given / When / Then");
    const at = ac.tasks || [], ts = ac.tests || [];
    if (!at.length) add("error", "RQP-07", where, "no task implements this criterion");
    if (!ts.length) add("error", "RQP-07", where, "no test case covers this criterion");
    for (const id of at) { if (!tasks.has(id)) add("error", "RQP-07", where, `unknown task ${id}`); else usedTasks.add(id); }
    for (const id of ts) if (!tests.has(id)) add("error", "RQP-07", where, `unknown test ${id}`);

    if (atLeast("accept")) {
      if (!RESULTS.includes(ac.result)) add("error", "RQT-07", where, `no result (expected one of ${RESULTS.join(", ")})`);
      else if (ac.result === "Pass") {
        if (!text(ac.evidence)) add("error", "RQT-07", where, "Pass without evidence");
        for (const id of ts) {
          const t = tests.get(id);
          if (t && t.result !== "Pass") add("error", "RQT-02", where, `marked Pass but test ${id} is '${t.result || "not run"}'`);
        }
      } else if (ac.result === "Changed") {
        if (!ac.decision) add("error", "RQD-04", where, "Changed without a decision reference");
      } else if (!ac.owner && !ac.notes) add("error", "RQT-07", where, `${ac.result} without owner or reason`);
    }
  }
}
for (const id of tasks.keys()) if (!usedTasks.has(id)) add("info", "RQD-05", id, "task not linked to any criterion (enabler or scope creep?)");

// Gate B — build
if (atLeast("build")) {
  if (!gates.B || !gates.B.passed) add("error", "RQP-08", "gates.B", "Gate B (approved to build) not passed");
  for (const t of tasks.values()) {
    if (t.status === "done" && !(t.elements || []).length) add("warning", "RQI-10", t.id, "done but no elements recorded");
  }
}

// Gate C — accept
if (atLeast("accept")) {
  for (const t of tasks.values()) if (t.status !== "done" && t.status !== "dropped") add("warning", "RQI-10", t.id, `task still '${t.status || "todo"}'`);
  for (const t of tests.values()) if (!t.result) add("warning", "RQT-02", t.id, "test case has no result");
  if (!data.manualSteps) add("warning", "RQD-02", file, "no manualSteps list (write [] if there are none)");
  const claimsDone = gates.C?.passed === true;
  if (claimsDone) {
    for (const story of stories) for (const ac of story.acceptanceCriteria || []) {
      if (ac.status !== "Dropped" && !["Pass", "Changed"].includes(ac.result)) add("error", "RQE-02", `${story.id} ${ac.id}`, "Gate C cannot pass with failed, blocked or untested criteria");
    }
    for (const t of tasks.values()) if (t.status !== "done" && !(t.status === "dropped" && text(t.decision))) add("error", "RQE-02", t.id, "Gate C has unfinished work");
    for (const step of data.manualSteps || []) if (!object(step) || step.status !== "done" || !text(step.evidence)) add("error", "RQE-02", "manualSteps", "Gate C has an outstanding or unverified manual step");
    const baseline = data.baseline || {};
    for (const field of ["sourceRevision", "applicationVersion", "environment"]) if (!text(baseline[field])) add("error", "RQE-03", `baseline.${field}`, "record the baseline that was tested before claiming acceptance");
  }
  for (const t of tests.values()) if (t.result === "Pass" && !text(t.evidence)) add("error", "RQE-03", t.id, "passing test needs its own evidence reference");
  if (!claimsDone) add("info", "RQT-07", "gates.C", "Gate C not passed: this is a verification report, not a completion claim");
  // Definition of Done (RQD-06, RQD-07, RQT-10)
  const DOD = { publishedWithoutBrokenReferences: "RQD-06", noNewWarnings: "RQD-06", noNewAiMentorFindings: "RQD-06", peerReviewed: "RQD-06", configDocumented: "RQD-06", regressionPassed: "RQT-10", demoed: "RQD-07" };
  const dod = data.dod || {};
  for (const [k, rule] of Object.entries(DOD)) {
    if (dod[k] === true) continue;
    const level = claimsDone ? "error" : "warning";
    add(level, rule, `dod.${k}`, dod[k] === false ? "Definition of Done item not met" : "Definition of Done item not recorded");
  }
}

const errors = findings.filter((f) => f.level === "error").length;
const warnings = findings.filter((f) => f.level === "warning").length;
if (asJson) console.log(JSON.stringify({ phase, errors, warnings, findings }, null, 2));
else {
  for (const f of findings) console.log(`${f.level.padEnd(7)} ${f.rule}  ${f.where}  ${f.message}`);
  const nAc = stories.reduce((n, s) => n + (s.acceptanceCriteria || []).length, 0);
  console.log(`\nphase ${phase}: ${stories.length} stories, ${nAc} criteria, ${tasks.size} tasks, ${tests.size} tests — ${errors} error(s), ${warnings} warning(s)`);
}
process.exit(errors ? 1 : 0);

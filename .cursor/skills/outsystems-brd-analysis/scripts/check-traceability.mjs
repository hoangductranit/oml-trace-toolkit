#!/usr/bin/env node
// check-traceability.mjs — checks a requirements register JSON (Node.js 16+, no packages).
//
//   node scripts/check-traceability.mjs <register.json> [--json]
//
// Register shape: see templates/requirements-register.md. Findings use the
// outsystems-brd-analysis rule IDs:
//   BRT-01  orphans: Must/Should requirement without a story, story without a requirement,
//           task without a story, unknown references                    error / warning
//   BRI-08  no stakeholder with decision authority                     warning
//   BRX-01  objective with no requirement or no success criteria; requirement pointing to an
//           unknown objective                                           warning
//   BRS-08  story without an epic once the register uses epics         warning
//   BRS-09  story sized above 3 development days                       warning
//   BRX-11  story without acceptance criteria                           error
//   BRS-02  story that writes data with no negative or permission criterion   warning
//   BRS-04  story without tasks; task with an unknown layer or without module   warning / error
//   BRS-06  NFR not covered by any story or task                         error
//   BRM-01  task module suffix does not match its layer                  warning
//   BRC-04  question or assumption without a valid severity              error
//   BRC-01 / BRC-02 / BRR-01  story marked ready/in-progress/done while a Blocker question
//           is open or a Blocker assumption is unconfirmed              error
//   (duplicate IDs are reported as BRT-01 errors)
// Exit code: 1 if any error, else 0.
import { readFileSync, existsSync } from "node:fs";

const args = process.argv.slice(2);
const json = args.includes("--json");
const file = args.find((a) => !a.startsWith("--"));
if (!file || !existsSync(file)) {
  console.error("usage: node check-traceability.mjs <register.json> [--json]");
  process.exit(2);
}
let reg;
try { reg = JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, "")); }
catch (e) { console.error(`invalid JSON: ${e.message}`); process.exit(2); }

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
if (!object(reg)) shapeErrors.push("root must be an object");
else {
  for (const key of ["objectives", "requirements", "stories", "tasks", "questions", "assumptions", "stakeholders"]) {
    const rows = array(reg, key, "root");
    for (const row of rows) {
      for (const field of ["id", "status", "severity", "answer", "decision", "evidence", "result"]) {
        if (row[field] !== undefined && row[field] !== null && typeof row[field] !== "string") shapeErrors.push(`${key}.${field} must be a string`);
      }
      for (const field of ["objectives", "requirements", "affects"]) array(row, field, key, false);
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
  if (reg.gates !== undefined) {
    if (!object(reg.gates)) shapeErrors.push("gates must be an object");
    else for (const [key, gate] of Object.entries(reg.gates)) {
      if (!object(gate) || typeof gate.passed !== "boolean") shapeErrors.push(`gates.${key}.passed must be a boolean`);
    }
  }
  if (reg.dod !== undefined && !object(reg.dod)) shapeErrors.push("dod must be an object");
  if (reg.manualSteps !== undefined && !Array.isArray(reg.manualSteps)) shapeErrors.push("manualSteps must be an array");
}
if (shapeErrors.length) { console.error(shapeErrors.join("\n")); process.exit(2); }

const arr = (k) => (Array.isArray(reg[k]) ? reg[k] : []);
const objectives = arr("objectives"), requirements = arr("requirements"), stories = arr("stories");
const tasks = arr("tasks"), questions = arr("questions"), assumptions = arr("assumptions");
const findings = [];
const add = (rule, level, id, message) => findings.push({ rule, level, id, message });

if (!requirements.length || !stories.length) add("BRE-01", "error", "register", "requirements and stories must be nonempty for a readiness review");
for (const [key, rows] of Object.entries({objectives, requirements, stories, tasks, questions, assumptions})) {
  for (const row of rows) if (!text(row.id)) add("BRE-01", "error", key, "record has no nonempty ID");
}
for (const story of stories) {
  const seen = new Set();
  for (const ac of story.acceptanceCriteria || []) {
    if (!text(ac.id) || seen.has(ac.id)) add("BRE-01", "error", story.id, "missing or duplicate criterion ID within story");
    seen.add(ac.id);
  }
}

// duplicate IDs across the register
const all = [...objectives, ...requirements, ...stories, ...tasks, ...questions, ...assumptions].map((x) => x && x.id).filter(Boolean);
const seen = new Set();
for (const id of all) { if (seen.has(id)) add("BRT-01", "error", id, "Duplicate ID in the register"); seen.add(id); }

const ids = (list) => new Set(list.map((x) => x.id));
const objIds = ids(objectives), reqIds = ids(requirements), storyIds = ids(stories);
const SEVERITIES = ["Blocker", "Major", "Minor"];
const LAYERS = ["CS", "BL", "CW", "FE", "IS", "Sync", "API", "BPT", "Lib", "Config", "Test", "Manual"];
const SUFFIX = { CS: /_CS$/, BL: /_BL$/, CW: /_M?CW$/, FE: /(_Front_?End|_FE|_Portal|_App|_Backoffice|_BO)$/i, IS: /_IS$/, Sync: /_(Sync|Eng)$/, API: /_API$/, BPT: /_(BL|BPT|WF)$/, Lib: /_Lib$/ };

// stakeholders: someone must be able to decide
const stakeholders = arr("stakeholders");
if (!stakeholders.some((s) => s && s.decisionAuthority === true)) {
  add("BRI-08", "warning", "stakeholders", stakeholders.length ? "No stakeholder has decision authority" : "No stakeholder register: record who decides (product owner / sponsor)");
}
// objectives
for (const o of objectives) {
  if (!requirements.some((r) => (r.objectives || []).includes(o.id))) add("BRX-01", "warning", o.id, "Objective is not linked to any requirement");
  if (!o.successCriteria) add("BRX-01", "warning", o.id, "Objective has no success criteria (KPI baseline -> target)");
}
// story map: once epics are used, every story needs one; stories should stay small
const usesEpics = stories.some((s) => s && s.epic);
for (const s of stories) {
  if (usesEpics && !s.epic) add("BRS-08", "warning", s.id, "Story is not placed under an epic on the story map");
  if (typeof s.sizeDays === "number" && s.sizeDays > 3) add("BRS-09", "warning", s.id, `Story is sized at ${s.sizeDays} dev days: split it (SPIDR) to 1-3 days`);
}
// requirements
for (const r of requirements) {
  for (const o of r.objectives || []) if (!objIds.has(o)) add("BRX-01", "warning", r.id, `Links to unknown objective ${o}`);
  const prio = String(r.priority || "").toLowerCase();
  const coveredByStory = stories.some((s) => (s.requirements || []).includes(r.id));
  const coveredByTask = tasks.some((t) => (t.requirements || []).includes(r.id));
  if (r.type === "NFR") {
    if (!coveredByStory && !coveredByTask) add("BRS-06", "error", r.id, "Non-functional requirement is not covered by any story or task");
  } else if (!["obj", "won't", "wont"].includes(prio) && r.type !== "OBJ" && !coveredByStory) {
    const level = ["must", "should", ""].includes(prio) ? "error" : "warning";
    add("BRT-01", level, r.id, `${r.priority || "Unprioritized"} requirement has no story`);
  }
  if (!r.source) add("BRT-01", "warning", r.id, "Requirement has no source reference");
}
// A task reference must not silently claim coverage of an unknown requirement.
for (const task of tasks) for (const id of task.requirements || []) {
  if (!reqIds.has(id)) add("BRT-01", "error", task.id, `Task links to unknown requirement ${id}`);
}

// questions and assumptions
for (const q of [...questions, ...assumptions]) {
  if (!SEVERITIES.includes(q.severity)) add("BRC-04", "error", q.id, `Severity "${q.severity ?? ""}" is not Blocker, Major or Minor`);
  for (const s of q.affects || []) if (!storyIds.has(s)) add("BRT-01", "warning", q.id, `Affects unknown story ${s}`);
}
for (const q of questions) {
  if (!["open", "answered", "closed"].includes(q.status || "open")) add("BRE-02", "error", q.id, "unknown question status");
  if (["answered", "closed"].includes(q.status) && !text(q.answer)) add("BRE-02", "error", q.id, "closed question needs a recorded answer");
}
for (const a of assumptions) {
  if (!["unconfirmed", "confirmed"].includes(a.status || "unconfirmed")) add("BRE-02", "error", a.id, "unknown assumption status");
  if (a.status === "confirmed" && (!text(a.decision) || !text(a.confirmedBy))) add("BRE-02", "error", a.id, "confirmed assumption needs decision and decision owner");
}
for (const q of [...questions, ...assumptions]) {
  if (q.severity === "Blocker" && !(q.affects || []).length && q.scope !== "global") add("BRE-02", "error", q.id, "assign affected stories or explicit global scope");
}
const openBlockers = questions.filter((q) => q.severity === "Blocker" && String(q.status).toLowerCase() !== "answered" && String(q.status).toLowerCase() !== "closed");
const unconfirmedBlockerAssumptions = assumptions.filter((a) => a.severity === "Blocker" && String(a.status).toLowerCase() !== "confirmed");

// stories
for (const s of stories) {
  const reqs = s.requirements || [];
  if (!reqs.length) add("BRT-01", "error", s.id, "Story traces to no requirement");
  for (const r of reqs) if (!reqIds.has(r)) add("BRT-01", "error", s.id, `Traces to unknown requirement ${r}`);
  const acs = s.acceptanceCriteria || [];
  if (!acs.length) add("BRX-11", "error", s.id, "Story has no acceptance criteria");
  else if (s.hasWrite && !acs.some((a) => ["negative", "permission"].includes(a.kind))) {
    add("BRS-02", "warning", s.id, "Story writes data but has no negative or permission criterion");
  }
  const myTasks = tasks.filter((t) => t.story === s.id);
  if (!myTasks.length) add("BRS-04", "warning", s.id, "Story has no technical tasks");
  const status = String(s.status || "draft").toLowerCase();
  if (["ready", "in-progress", "done"].includes(status)) {
    const q = openBlockers.filter((x) => (x.scope === "global" || (x.affects || []).includes(s.id)));
    if (q.length) add("BRC-02", "error", s.id, `Story is "${s.status}" but Blocker question(s) ${q.map((x) => x.id).join(", ")} are open`);
    const a = unconfirmedBlockerAssumptions.filter((x) => (x.scope === "global" || (x.affects || []).includes(s.id)));
    if (a.length) add("BRC-01", "error", s.id, `Story is "${s.status}" but relies on unconfirmed Blocker assumption(s) ${a.map((x) => x.id).join(", ")}`);
    if (!acs.length || !myTasks.length) add("BRR-01", "error", s.id, `Story is "${s.status}" but lacks ${!acs.length ? "criteria" : "tasks"}`);
  }
}
// tasks
for (const t of tasks) {
  if (!t.story) add("BRT-01", "error", t.id, "Task is not linked to a story");
  else if (!storyIds.has(t.story)) add("BRT-01", "error", t.id, `Task links to unknown story ${t.story}`);
  if (!LAYERS.includes(t.layer)) add("BRS-04", "error", t.id, `Layer "${t.layer ?? ""}" is not one of ${LAYERS.join(", ")}`);
  if (!["Config", "Test", "Manual"].includes(t.layer) && !t.module) add("BRS-04", "error", t.id, "Task does not name its target module");
  if (t.module && SUFFIX[t.layer] && !SUFFIX[t.layer].test(t.module)) add("BRM-01", "warning", t.id, `Module "${t.module}" does not look like a ${t.layer} module`);
}
const count = (lv) => findings.filter((f) => f.level === lv).length;
const summary = {
  objectives: objectives.length, requirements: requirements.length, stories: stories.length, tasks: tasks.length,
  openBlockers: openBlockers.length, errors: count("error"), warnings: count("warning"),
};
if (json) console.log(JSON.stringify({ summary, findings }, null, 2));
else {
  for (const f of findings) console.log(`${f.level.padEnd(7)} ${f.rule}  ${f.id}: ${f.message}`);
  console.log(`\n${summary.requirements} requirements, ${summary.stories} stories, ${summary.tasks} tasks, ${summary.openBlockers} open Blocker question(s): ${summary.errors} error(s), ${summary.warnings} warning(s)`);
}
process.exit(summary.errors ? 1 : 0);

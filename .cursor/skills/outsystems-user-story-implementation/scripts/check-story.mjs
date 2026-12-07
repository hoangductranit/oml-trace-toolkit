#!/usr/bin/env node
// Lints user-story text before analysis (Node.js 16+, no packages).
//   node scripts/check-story.mjs <file|folder> [--json] [--strict]
// Reads .md / .txt files. A file may hold several stories: each starts at a line that begins with a story ID
// (US-01, US-AP-07, BA-13686, "Story 3") or a Markdown heading containing one. Without IDs the file is one story.
// Exit code: 0 = no errors (warnings allowed unless --strict), 1 = errors, 2 = usage error.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, extname } from "node:path";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const strict = args.includes("--strict");
const target = args.find((a) => !a.startsWith("--"));
if (!target || !existsSync(target)) {
  console.error("usage: node scripts/check-story.mjs <file|folder> [--json] [--strict]");
  process.exit(2);
}

function listFiles(p) {
  if (statSync(p).isDirectory()) return readdirSync(p).flatMap((n) => listFiles(join(p, n)));
  return [".md", ".txt"].includes(extname(p).toLowerCase()) ? [p] : [];
}

const VAGUE = [
  "etc", "and/or", "appropriate", "relevant", "as needed", "if applicable", "user-friendly", "user friendly",
  "fast", "quickly", "easy", "easily", "flexible", "some", "several", "many", "normally", "usually",
  "similar to", "same as before", "as required", "and so on", "properly", "correctly",
];
const OPEN = /\b(TBC|TBD|TBA|to be confirmed|to be defined)\b/i;
// Personal-data patterns (generic). Placeholders such as 784-XXXX-XXXXXXX-X or user@example.com are not flagged.
const PII = [
  [/\b[A-Za-z0-9._%+-]+@(?!example\.(?:com|org)\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/, "e-mail address"],
  [/(?:\+|\b00)\d{1,3}[\s-]?\d{2,3}[\s-]?\d{3}[\s-]?\d{3,4}\b|\b0\d{9}\b/, "phone number"],
  [/\b\d{3}-?\d{4}-?\d{7}-?\d\b/, "national-ID-like number"],
];
const ID_LINE = /^\s*(?:#{1,6}\s+)?(?:\*\*)?((?:US|UC|STORY|Story)[-_ ]?(?:[A-Z]{1,6}[-_])?\d+|[A-Z][A-Z0-9]{1,9}-\d{1,6})\b/;

const SECTIONS = [
  { key: "actors", re: /^\W*(actor|actors|roles?|user roles?)\b/im, rule: "RQA-06", level: "warning", msg: "no Actors section: map each actor to a platform role" },
  { key: "pre", re: /^\W*(pre-?conditions?)\b/im, rule: "RQA-07", level: "warning", msg: "no Preconditions section" },
  { key: "trigger", re: /^\W*(trigger|triggers)\b/im, rule: "RQA-07", level: "warning", msg: "no Trigger section" },
  { key: "flow", re: /^\W*(basic flow|main flow|flow|steps|description|scenario)\b/im, rule: "RQA-07", level: "warning", msg: "no flow / description section" },
  { key: "rules", re: /^\W*(business rules?|rules|validation rules?)\b/im, rule: "RQA-08", level: "warning", msg: "no Business Rules section: rules hidden in prose are easy to miss" },
  { key: "exceptions", re: /^\W*(exception|exceptions|exception handling|error handling|alternative flows?)\b/im, rule: "RQA-07", level: "info", msg: "no exception / alternative flow section: ask what happens on failure, cancel and double submit" },
];

function splitStories(text, file) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const starts = [];
  lines.forEach((l, i) => {
    const m = l.match(ID_LINE);
    if (!m) return;
    // a story start must be followed (within 15 lines) by story-ish content, to skip references like "see US-02"
    const ahead = lines.slice(i, i + 15).join("\n");
    if (/\b(as an?|as the|i want|summary|description|acceptance criteria)\b/i.test(ahead) && !/^\s*[-*•]\s/.test(l)) starts.push({ i, id: m[1] });
  });
  // drop starts inside the same story when the ID repeats on consecutive lines
  const uniq = starts.filter((s, k) => k === 0 || s.i - starts[k - 1].i > 2);
  if (!uniq.length) return [{ id: file, start: 0, lines }];
  return uniq.map((s, k) => ({ id: s.id, start: s.i, lines: lines.slice(s.i, k + 1 < uniq.length ? uniq[k + 1].i : lines.length) }));
}

function acSection(lines) {
  const idx = lines.findIndex((l) => /\bacceptance criteria\b/i.test(l));
  if (idx < 0) return null;
  // the AC section ends at the next known non-AC heading (localization, notes, attachments, activity...)
  let end = lines.length;
  for (let j = idx + 1; j < lines.length; j++) {
    if (/^\W*(localization|localisation|translation|notes|attachments|activity|supporting design|definition of done)\b/i.test(lines[j])) { end = j; break; }
  }
  return { start: idx, lines: lines.slice(idx + 1, end) };
}

const findings = [];
const add = (level, rule, file, story, line, message) => findings.push({ level, rule, file, story, line, message });

for (const file of listFiles(target)) {
  const text = readFileSync(file, "utf8");
  for (const st of splitStories(text, file)) {
    const body = st.lines.join("\n");
    const lineOf = (k) => st.start + k + 1;

    // Story form
    const hasAs = /\bas (an?|the)\s+[^,\n]{2,80}/i.test(body) || /بصفتي|بصفتى/.test(body);
    const hasWant = /\bi (want|need|would like)\b/i.test(body) || /أريد|اريد/.test(body);
    const hasSo = /\bso that\b/i.test(body) || /حتى|لكي|بحيث/.test(body);
    if (!hasAs || !hasWant) add("error", "RQA-05", file, st.id, lineOf(0), "no 'As a <actor>, I want <capability>' statement");
    else if (!hasSo) add("warning", "RQA-05", file, st.id, lineOf(0), "no 'so that <outcome>': the business objective is missing");
    if (/\bas the system\b/i.test(body)) add("info", "RQP-04", file, st.id, lineOf(0), "'As the System' story: choose the mechanism (synchronous, timer, Light BPT, BPT, CMF, outbox)");

    for (const s of SECTIONS) if (!s.re.test(body)) add(s.level, s.rule, file, st.id, lineOf(0), s.msg);

    // Acceptance criteria
    const ac = acSection(st.lines);
    if (!ac) {
      add("error", "RQA-15", file, st.id, lineOf(0), "no Acceptance Criteria section");
    } else {
      const acText = ac.lines.join("\n");
      const givens = (acText.match(/\bgiven\b/gi) || []).length;
      const thens = (acText.match(/\bthen\b/gi) || []).length;
      if (!givens) add("error", "RQA-15", file, st.id, lineOf(ac.start), "acceptance criteria are not written as Given / When / Then");
      else if (thens < givens) add("warning", "RQA-15", file, st.id, lineOf(ac.start), `${givens} 'Given' but ${thens} 'Then': some criteria have no observable result`);
      // one When per criterion; no IF/OR branching inside a scenario; declarative wording
      const blocks = acText.split(/\bgiven\b/i).slice(1);
      let uiSteps = 0;
      blocks.forEach((b, k) => {
        const whens = (b.match(/\bwhen\b/gi) || []).length;
        if (whens > 1) add("warning", "RQA-15", file, st.id, lineOf(ac.start), `criterion ${k + 1} has ${whens} 'When' clauses: split it`);
        const unquoted = b.replace(/"[^"]*"|“[^”]*”|«[^»]*»/g, "");
        if (/\b(if|otherwise|else|unless)\b/i.test(unquoted) || /\bor\b(?! (more|less|equal|later|earlier)\b)/i.test(unquoted.replace(/\b(Arabic or English|English or Arabic|email and in-app|and\/or)\b/gi, "")))
          add("warning", "RQA-15", file, st.id, lineOf(ac.start), `criterion ${k + 1} branches (if / or / otherwise): write one scenario per branch`);
        if (/\b(click|clicks|press|presses|type|types|select the dropdown|scroll)\b/i.test(unquoted)) uiSteps++;
      });
      if (blocks.length && uiSteps / blocks.length > 0.5)
        add("info", "RQA-15", file, st.id, lineOf(ac.start), "most criteria describe UI mechanics (click/type): prefer business-language behaviour; keep labels in the UI section");
      if (blocks.length > 8)
        add("info", "RQV-07", file, st.id, lineOf(ac.start), `${blocks.length} scenarios: consider splitting the story (SPIDR: paths, data, rules)`);
      if (!/\b(not|cannot|can't|without|invalid|mandatory|required|refus\w*|reject\w*|error|blocked|denied|shall not|isn't|is not)\b/i.test(acText))
        add("warning", "RQA-15", file, st.id, lineOf(ac.start), "no negative criterion (missing input, wrong state, refusal): propose one");
      if (!/\b(role|permission|authori[sz]\w*|only (the|a|an)\b|not allowed|read-only|cannot see|don't see|do not see|hidden)\b/i.test(acText))
        add("warning", "RQA-15", file, st.id, lineOf(ac.start), "no role / permission criterion: propose one per actor that must not perform the action");
      const multilingual = /\b(arabic|rtl|right-to-left|translation|locali[sz]ation|bilingual)\b/i.test(body) || /[؀-ۿ]{3,}/.test(body);
      if (multilingual && !/\b(language|arabic|english|rtl|right-to-left)\b/i.test(acText))
        add("warning", "RQA-13", file, st.id, lineOf(ac.start), "the story is multilingual but no criterion checks language / RTL");
    }

    // Notification IDs referenced
    const ntf = [...new Set(body.match(/\bNTF[-_][A-Z0-9-]+\b/g) || [])];
    if (ntf.length) add("info", "RQA-12", file, st.id, lineOf(0), `notifications referenced: ${ntf.join(", ")} — check recipients, channel and texts in the catalog`);

    // Vague words, open items and personal data
    st.lines.forEach((l, k) => {
      for (const [re, what] of PII) if (re.test(l)) add("warning", "RQA-18", file, st.id, lineOf(k), `possible personal data (${what}): replace with a placeholder before sharing with an AI agent`);
      const clean = l.replace(/"[^"]*"|“[^”]*”|«[^»]*»/g, ""); // ignore quoted UI labels
      for (const w of VAGUE) {
        const re = new RegExp(`(^|[^\\w])${w.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}([^\\w]|$)`, "i");
        if (re.test(clean)) add("warning", "RQV-05", file, st.id, lineOf(k), `vague wording '${w}': replace with a concrete value or ask`);
      }
      if (OPEN.test(clean)) add("warning", "RQC-05", file, st.id, lineOf(k), "open item (TBC/TBD): log it in the clarification log");
      if (/\b(should)\b/i.test(clean) && !/\bshould not\b/i.test(clean) && /\b(system|user)\b/i.test(clean))
        add("info", "RQA-08", file, st.id, lineOf(k), "'should' in a requirement: confirm whether it means 'must'");
    });
  }
}

const errors = findings.filter((f) => f.level === "error").length;
const warnings = findings.filter((f) => f.level === "warning").length;
if (asJson) {
  console.log(JSON.stringify({ errors, warnings, findings }, null, 2));
} else {
  for (const f of findings) console.log(`${f.level.padEnd(7)} ${f.rule}  ${f.file}:${f.line}  [${f.story}]  ${f.message}`);
  console.log(`\n${errors} error(s), ${warnings} warning(s), ${findings.length - errors - warnings} info`);
}
process.exit(errors || (strict && warnings) ? 1 : 0);

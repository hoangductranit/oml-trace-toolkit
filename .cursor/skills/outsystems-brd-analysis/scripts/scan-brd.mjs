#!/usr/bin/env node
// scan-brd.mjs — heuristic scanner for requirement documents (Node.js 16+, no packages).
//
//   node scripts/scan-brd.mjs <file-or-folder> [more...] [--glossary terms.txt] [--json] [--no-info]
//
// Reads .md and .txt files (export Word/PDF to text first). Reports findings with the
// rule IDs of the outsystems-brd-analysis skill:
//   BRI-01  truncated source ("message clipped")                       error
//   BRQ-12  placeholders (TBC, TBD, TBA, ???, "to be confirmed")        warning
//   BRQ-02  vague terms (appropriate, fast, if available, as needed…)   warning
//   BRQ-06  unquantified performance/availability statements; stories without Given/When/Then   warning
//   BRQ-08  story criteria with no negative case                       warning
//   BRQ-09  hard-coded amounts, percentages, durations                  warning
//   BRQ-05  dangling references (IDs, "the X section"), gaps in table numbering,
//           duplicate acceptance-criteria IDs                           error / warning
//   BRQ-04  near-duplicate status names; statuses missing from the glossary   warning / info
//   BRQ-13  weak modality (should, may, recommended, optional…)        info
//   BRQ-15  ISO 29148 language smells: loopholes, superlatives, comparatives, open-ended
//           terms, weak phrases, vague pronouns (warning); negative statements (info)
//   BRQ-16  compound requirement (more than one "shall"/"must" in a statement)  warning
//   BRS-01  story without "I want" / "so that"                          info
//   BRS-10  UI mechanics (click, tap, button…) in a Given/When step     info
// Exit code: 1 if any error-level finding, else 0. The scanner is a net, not a judge:
// review every finding against the text.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, extname, relative } from "node:path";

const args = process.argv.slice(2);
const json = args.includes("--json");
const noInfo = args.includes("--no-info");
let glossary = null;
const gi = args.indexOf("--glossary");
if (gi >= 0) {
  const gp = args[gi + 1];
  if (!gp || !existsSync(gp)) { console.error("--glossary needs an existing file"); process.exit(2); }
  glossary = new Set(readFileSync(gp, "utf8").split(/\r?\n/).map((s) => norm(s)).filter(Boolean));
}
const inputs = args.filter((a, i) => !a.startsWith("--") && !(gi >= 0 && i === gi + 1));
if (!inputs.length) {
  console.error("usage: node scan-brd.mjs <file-or-folder> [...] [--glossary terms.txt] [--json] [--no-info]");
  process.exit(2);
}

function collect(p, out) {
  if (!existsSync(p)) { console.error(`not found: ${p}`); process.exit(2); }
  if (statSync(p).isDirectory()) {
    for (const n of readdirSync(p).sort()) collect(join(p, n), out);
  } else if ([".md", ".txt", ".markdown"].includes(extname(p).toLowerCase())) out.push(p);
  return out;
}
const files = inputs.flatMap((p) => collect(p, []));

function norm(s) {
  return s.toLowerCase().replace(/[“”"'’]/g, "").replace(/[^a-z0-9؀-ۿ ]+/g, " ").replace(/\s+/g, " ").trim();
}

const findings = [];
const add = (rule, level, file, line, message, quote) => {
  if (noInfo && level === "info") return;
  if (findings.some((f) => f.rule === rule && f.file === file && f.line === line && f.message === message)) return;
  findings.push({ rule, level, file, line, message, quote: quote ? quote.trim().slice(0, 160) : undefined });
};

// ---------- word lists ----------
const VAGUE = [
  "appropriate", "appropriately", "user-friendly", "user friendly", "fast", "quickly", "easy", "easily", "flexible",
  "efficient", "efficiently", "adequate", "sufficient", "reasonable", "as needed", "as appropriate", "as required",
  "if applicable", "where applicable", "if available", "where available", "if needed", "where relevant", "if relevant",
  "where appropriate", "etc", "and/or", "various", "normally", "usually", "prominent", "seamless", "intuitive",
  "minimal", "robust", "timely", "relevant information", "and so on", "some", "several",
];
const VAGUE_AR = ["مناسب", "حسب الحاجة", "إن أمكن", "عند الحاجة", "إذا لزم", "وغيرها", "بشكل سريع", "سهل الاستخدام"];
const WEAK = ["should", "may", "might", "could", "recommended", "recommend", "optional", "optionally", "nice to have", "low priority", "ideally"];
const vagueRe = new RegExp(`(?<![\\w-])(${VAGUE.map(esc).join("|")})(?![\\w-])`, "i");
const weakRe = new RegExp(`(?<![\\w-])(${WEAK.map(esc).join("|")})(?![\\w-])`, "i");
function esc(s) { return s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"); }

// ISO/IEC/IEEE 29148 requirement-language smells (Femmer et al.) and NASA ARM weak phrases.
const SMELLS = [
  ["loophole", /(?<![\w-])(as far as possible|wherever possible|where possible|if possible|as much as possible|to the extent (?:possible|practicable)|if feasible|where feasible|if practical)(?![\w-])/i],
  ["superlative", /(?<![\w-])(best|fastest|quickest|easiest|most (?:efficient|effective|secure|reliable|appropriate|accurate)|optimal|optimum|state[- ]of[- ]the[- ]art|maximi[sz]e|minimi[sz]e)(?![\w-])/i],
  ["comparative", /(?<![\w-])(better|faster|quicker|easier|more (?:efficient|effective|secure|reliable|user[- ]friendly|intuitive|accurate|flexible)|improved?|enhanced (?:performance|usability|experience|security))(?![\w-])/i],
  ["open-ended term", /(?<![\w-])((?:including )?but not limited to|among others|and the like|and similar|(?:shall|must|should|will) support)(?![\w-])/i],
  ["weak phrase", /(?<![\w-])(be able to|capable of|effective(?!\s+(?:date|from|to|on|until))|effectively|easy to|in a timely manner|feasible)(?![\w-])/i],
];
const vaguePronounRe = /(?:^|[.;:]\s+|^[\s>*_#|-]*)(It|This|That|They|These|Those)\s+(shall|must|should|will)\b/;
const negativeStmtRe = /\b(shall|must|should|will)\s+(not|never)\b/i;
const modalRe = /\b(shall|must)\b/gi;
const uiMechanicRe = /\b(click(?:s|ed|ing)?|tap(?:s|ped)?|press(?:es)?|double-click|scroll(?:s)?|navigate[sd]? to|drop-?down|check ?box|radio button|button)\b/i;
const placeholderRe = /(?<![\w-])(TBC|TBD|TBA)(?![\w-])|\?\?\?|to be (?:confirmed|decided|defined|agreed)|lorem ipsum/i;
const clippedRe = /message clipped|view entire message|\[truncated\]/i;
const currencyRe = /(?:\b(?:AED|USD|EUR|GBP|SAR|EGP|KWD|QAR|BHD|OMR|JOD)\s?\d[\d,.]*|\$\s?\d[\d,.]*|\b\d[\d,.]*\s?(?:AED|USD|EUR|GBP|SAR|EGP|KWD|QAR|BHD|OMR|JOD)\b)/;
const durationRe = /\b\d+(?:\.\d+)?\s*(?:working\s+|business\s+|calendar\s+)?(?:days?|hours?|hrs?|minutes?|mins?|weeks?|months?|years?)\b(?!\s+ago)/i;
const percentRe = /\b\d+(?:\.\d+)?\s?%/;
const perfRe = /\b(performance|response time|load(?:s|ing)? (?:fast|quickly)|scalab\w*|availability|uptime|high[- ]volume|real[- ]time)\b/i;
// Leading markers use one flat character class: nested quantifiers backtrack catastrophically on "____" dividers.
const storyStartRe = /^[\s>*_#|-]*(?:\d+[.)]\s*)?(?:summary\s*:?\s*)?as (?:a|an|the)\s+\S/i;
const acLabelRe = /^[\s>*_#|-]*(AC)[-\s]?0*(\d{1,3})\b/i;
const negativeRe = /\b(not|cannot|can't|can ?not|invalid|without|error|fail\w*|mandatory|required|reject\w*|denied|refus\w*|only|unauthori[sz]ed|read-only|no\s)\b/i;
const exampleRe = /\b(e\.g\.|example|for instance|such as)\b/i;
const idRe = /\b([A-Z]{2,6}(?:-[A-Z]{1,6})*-\d{1,4})\b(?![-\d])/g;
const defLineRe = /^[\s>*_#|-]*(?:\d+(?:\.\d+)*\.?\s+)?([A-Z]{2,6}(?:-[A-Z]{1,6})*-\d{1,4})\b/;
const sectionRefRe = /\b(?:in|see|under) the ([A-Z][A-Za-z0-9&/ ]{2,40}?) (?:section|chapter|appendix)\b/g;
const tableCapRe = /^\s*(?:[*_]+\s*)?Table\s+(\d+)\s*[–—:-]/i;
const statusQuoteRe = /\bstatus(?:es)?\b[^"“\n]{0,25}["“]([^"”\n]{3,60})["”]/gi;

// ---------- scan ----------
for (const file of files) {
  const rel = relative(process.cwd(), file) || file;
  const lines = readFileSync(file, "utf8").replace(/^﻿/, "").split(/\r?\n/);
  const defined = new Set();
  const referenced = new Map(); // id -> first line
  const tableCaps = [];
  const headings = lines.map((l) => norm(l));
  const statuses = new Map(); // norm -> {raw, line}
  const stories = [];
  let current = null;
  let inCode = false;

  lines.forEach((raw, i) => {
    const n = i + 1;
    if (/^\s*```/.test(raw)) { inCode = !inCode; return; }
    if (inCode || !raw.trim()) return;
    const line = raw;

    if (clippedRe.test(line)) add("BRI-01", "error", rel, n, "Source looks truncated: ask for the full text before analysing", line);
    const ph = line.match(placeholderRe);
    if (ph) add("BRQ-12", "warning", rel, n, `Placeholder "${ph[0]}": turn it into a question`, line);

    const v = line.match(vagueRe);
    if (v) add("BRQ-02", "warning", rel, n, `Vague term "${v[1]}": propose a precise, testable wording`, line);
    for (const w of VAGUE_AR) if (line.includes(w)) { add("BRQ-02", "warning", rel, n, `Vague term "${w}": propose a precise, testable wording`, line); break; }

    for (const [kind, re] of SMELLS) {
      const sm = line.match(re);
      if (sm) add("BRQ-15", "warning", rel, n, `${kind[0].toUpperCase() + kind.slice(1)} "${sm[1]}": rewrite with an EARS pattern and a measurable value`, line);
    }
    const vp = line.match(vaguePronounRe);
    if (vp) add("BRQ-15", "warning", rel, n, `Vague pronoun "${vp[1]} ${vp[2]}": name the subject`, line);
    const ng = line.match(negativeStmtRe);
    if (ng) add("BRQ-15", "info", rel, n, `Negative statement "${ng[0]}": state what the system does instead, or bound it`, line);
    if ((line.match(modalRe) || []).length > 1) add("BRQ-16", "warning", rel, n, "Compound requirement (several shall/must): split into singular requirements", line);

    const wk = line.match(weakRe);
    if (wk) add("BRQ-13", "info", rel, n, `Weak modality "${wk[1]}": confirm priority (Must/Should/Could)`, line);

    if (!exampleRe.test(line)) {
      const hv = line.match(currencyRe) || line.match(percentRe) || line.match(durationRe);
      if (hv) add("BRQ-09", "warning", rel, n, `Hard-coded value "${hv[0].trim()}": configurable? who maintains it? applies to in-flight records?`, line);
    }
    if (perfRe.test(line) && !/\d/.test(line)) add("BRQ-06", "warning", rel, n, "Non-functional statement without a measurable target", line);

    // IDs
    const d = line.match(defLineRe);
    if (d) defined.add(d[1]);
    for (const m of line.matchAll(idRe)) {
      if (d && m[1] === d[1] && m.index <= line.indexOf(d[1])) continue;
      if (!referenced.has(m[1])) referenced.set(m[1], n);
    }
    // section references
    for (const m of line.matchAll(sectionRefRe)) {
      const title = norm(m[1]);
      const found = headings.some((h, j) => j !== i && h.includes(title) && h.length <= title.length + 40);
      if (!found) add("BRQ-05", "warning", rel, n, `Referenced "${m[1]} section" not found in the provided sources`, line);
    }
    const tc = line.match(tableCapRe);
    if (tc) tableCaps.push({ num: +tc[1], line: n });

    // statuses
    for (const m of line.matchAll(statusQuoteRe)) {
      const k = norm(m[1]);
      if (k && !statuses.has(k)) statuses.set(k, { raw: m[1], line: n });
    }

    // stories and acceptance criteria
    if (storyStartRe.test(line)) {
      current = { line: n, text: [line], acs: [], acText: [], hasGiven: false };
      stories.push(current);
      return;
    }
    if (current) {
      current.text.push(line);
      const ac = line.match(acLabelRe);
      if (ac) current.acs.push({ num: +ac[2], line: n });
      if (/\bgiven\b/i.test(line)) current.hasGiven = true;
      if (current.hasGiven && /^[\s>*_#|-]*(?:\d+[.)]\s*)?(given|when)\b/i.test(line) && uiMechanicRe.test(line)) {
        add("BRS-10", "info", rel, n, "UI mechanics in a scenario step: describe the intent (declarative), keep labels in the texts list", line);
      }
      if (current.hasGiven || /acceptance criteria/i.test(line)) current.acText.push(line);
    }
  });

  // dangling references (IDs referenced but never defined at the start of a line)
  for (const [id, n] of referenced) {
    if (defined.has(id)) continue;
    if (/^(AC|ISO|IEC|WCAG|UTF|HTTP|TLS|ID)-/.test(id)) continue;
    add("BRQ-05", "warning", rel, n, `${id} is referenced but not defined in the provided sources`, lines[n - 1]);
  }
  // table caption gaps
  const nums = [...new Set(tableCaps.map((t) => t.num))].sort((a, b) => a - b);
  for (let k = 1; k < nums.length; k++) {
    if (nums[k] - nums[k - 1] > 1) {
      const t = tableCaps.find((x) => x.num === nums[k]);
      add("BRQ-05", "warning", rel, t.line, `Table numbering jumps from ${nums[k - 1]} to ${nums[k]}: is a table missing?`, lines[t.line - 1]);
    }
  }
  // stories
  stories.forEach((s, idx) => {
    const head = s.text.slice(0, 6).join(" ");
    if (!/\bI want\b/i.test(head) || !/\bso that\b/i.test(head)) add("BRS-01", "info", rel, s.line, "Story statement lacks \"I want\" or \"so that\"", lines[s.line - 1]);
    if (!s.hasGiven) add("BRQ-06", "warning", rel, s.line, "Story has no Given/When/Then acceptance criteria", lines[s.line - 1]);
    else if (!s.acText.some((l) => negativeRe.test(l))) add("BRQ-08", "warning", rel, s.line, "Acceptance criteria cover no negative case (invalid input, permission, failure)", lines[s.line - 1]);
    const seen = new Map();
    for (const a of s.acs) {
      if (seen.has(a.num)) add("BRQ-05", "error", rel, a.line, `Duplicate acceptance criterion AC${String(a.num).padStart(2, "0")} in the same story`, lines[a.line - 1]);
      seen.set(a.num, a.line);
    }
    if (s.acs.length && Math.min(...s.acs.map((a) => a.num)) > 1) {
      for (let p = 0; p < idx; p++) {
        const clash = s.acs.find((a) => stories[p].acs.some((b) => b.num === a.num));
        if (clash) {
          add("BRQ-05", "error", rel, clash.line, `AC${String(clash.num).padStart(2, "0")} continues another story's numbering and collides with it: ambiguous criterion ID`, lines[clash.line - 1]);
          break;
        }
      }
    }
  });
  // status drift
  const keys = [...statuses.keys()];
  const tok = (k) => new Set(k.split(" ").filter((t) => !["the", "a", "an", "for", "of", "to", "by"].includes(t)));
  for (let a = 0; a < keys.length; a++) {
    for (let b = a + 1; b < keys.length; b++) {
      const A = tok(keys[a]), B = tok(keys[b]);
      if (A.size < 2 && B.size < 2) continue;
      // tokens match when equal or when one abbreviates the other ("info" / "information")
      const same = (x, y) => x === y || (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x)));
      const inter = [...A].filter((t) => [...B].some((u) => same(t, u))).length;
      const jac = inter / (A.size + B.size - inter);
      if (jac >= 0.75) {
        const sb = statuses.get(keys[b]);
        add("BRQ-04", "warning", rel, sb.line, `Status "${sb.raw}" is close to "${statuses.get(keys[a]).raw}": same status with two names?`, lines[sb.line - 1]);
      }
    }
  }
  if (glossary) {
    for (const [k, s] of statuses) if (!glossary.has(k)) add("BRQ-04", "info", rel, s.line, `Status "${s.raw}" is not in the glossary`, lines[s.line - 1]);
  }
}

// ---------- report ----------
findings.sort((x, y) => (x.file + String(x.line).padStart(6, "0")).localeCompare(y.file + String(y.line).padStart(6, "0")));
const count = (lv) => findings.filter((f) => f.level === lv).length;
const summary = { files: files.length, errors: count("error"), warnings: count("warning"), info: count("info") };
if (json) {
  console.log(JSON.stringify({ summary, findings }, null, 2));
} else {
  for (const f of findings) console.log(`${f.file}:${f.line}  ${f.level.padEnd(7)} ${f.rule}  ${f.message}${f.quote ? `\n    > ${f.quote}` : ""}`);
  console.log(`\n${summary.files} file(s): ${summary.errors} error(s), ${summary.warnings} warning(s), ${summary.info} info`);
}
process.exit(summary.errors ? 1 : 0);

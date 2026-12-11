import type {
  Finding,
  Investigation,
  OmlModule,
  Portfolio,
  Severity,
  Suspect,
  TraceHop,
} from "../types";
import { buildGraph, entryPaths, refKey, type ElementRef, type TraceGraph } from "../graph";
import { normalizePortfolio } from "../model";
import { analyzeGraph } from "../analyzer";
import { classify, keywordsOf, type Keyword } from "./classify";

export * from "./classify";

/**
 * The issue investigator.
 *
 * You paste a bug report. It classifies the symptom from its own vocabulary,
 * finds the elements the report is talking about across every module in the
 * cache, walks the call graph to see what those elements actually reach, and
 * ranks the defects that could produce that symptom on that path.
 *
 * It spends no tokens, so it is also honest about its limits: every suspect
 * carries the assumptions it rests on and the checks that would confirm or kill
 * it, and an extraction gap on the path is reported rather than papered over.
 */

const SEVERITY_SCORE: Record<Severity, number> = { Critical: 34, High: 26, Medium: 16, Low: 8 };

export interface SearchHit {
  module: string;
  element?: string;
  node?: string;
  line?: number;
  /** Higher is better; the caller normalises whatever its index returns. */
  score: number;
  snippet?: string;
}

export interface InvestigateOptions {
  issue: string;
  /** Pre-computed audit findings. Recomputed from the portfolio when absent. */
  findings?: Finding[];
  /** Optional hits from the SQLite full-text index, used to boost ranking. */
  searchHits?: SearchHit[];
  /** Restrict the search to these modules. */
  scopeModules?: string[];
  limit?: number;
}

interface Mention {
  ref: ElementRef;
  module: OmlModule;
  score: number;
  reason: string;
}

export function investigate(portfolio: Portfolio, opts: InvestigateOptions): Investigation {
  const graph = buildGraph(normalizePortfolio(portfolio));
  return investigateGraph(graph, opts);
}

export function investigateGraph(graph: TraceGraph, opts: InvestigateOptions): Investigation {
  const issue = opts.issue.trim();
  const limit = opts.limit ?? 8;
  const notes: string[] = [];

  if (issue.length < 8) {
    return {
      issue,
      symptomClasses: ["Unknown"],
      keywords: [],
      scopeModules: [],
      entryPoints: [],
      suspects: [],
      notes: [
        "The report is too short to work from. Describe what the user did, what happened, and what you expected — the hub matches those words against the modules it holds.",
      ],
      aiTokensUsed: 0,
    };
  }

  const classification = classify(issue);
  const keywords = keywordsOf(issue);
  const findings = opts.findings ?? analyzeGraph(graph).findings;

  /* 1. which modules are in play */
  const named = namedModules(graph, keywords);
  const namedAny = [...named.exact, ...named.partial];
  const scopeModules =
    opts.scopeModules && opts.scopeModules.length > 0
      ? graph.modules.filter((m) =>
          opts.scopeModules?.some((s) => s.toLowerCase() === m.name.toLowerCase()),
        ).map((m) => m.name)
      : namedAny.length > 0
        ? namedAny
        : graph.modules.map((m) => m.name);

  if (namedAny.length === 0 && !opts.scopeModules?.length) {
    notes.push(
      `The report does not name a module, so all ${graph.modules.length} modules in the cache were searched.`,
    );
  }

  /* 2. which elements the report is talking about */
  const mentions = mentionedElements(graph, keywords, scopeModules, opts.searchHits);
  const entryPointHops: TraceHop[] = [];
  for (const mention of mentions.slice(0, 6)) {
    const element = graph.elements.get(refKey(mention.ref));
    if (element?.screen) {
      entryPointHops.push({
        module: mention.ref.module,
        element: mention.ref.element,
        kind: element.screen.kind,
        detail: mention.reason,
      });
      continue;
    }
    for (const path of entryPaths(graph, mention.ref, 2)) {
      const head = path.hops[0];
      if (!entryPointHops.some((h) => h.module === head.module && h.element === head.element)) {
        entryPointHops.push({ ...head, detail: mention.reason });
      }
    }
  }

  /* 3. the elements reachable from what was mentioned, so a cause one module
     away is still in scope */
  const reachable = reachableFrom(graph, mentions.map((m) => m.ref));

  /* 4. score every finding against the symptom, the keywords and the path */
  const scored = findings
    .map((finding) =>
      scoreFinding(finding, {
        classification,
        keywords,
        mentions,
        reachable,
        scopeModules,
        namedModules: named.exact,
        searchHits: opts.searchHits,
      }),
    )
    .filter((s) => s.confidence > 0)
    .sort(
      (a, b) =>
        b.confidence - a.confidence ||
        a.finding.module.localeCompare(b.finding.module) ||
        a.finding.ruleId.localeCompare(b.finding.ruleId),
    );

  // One defect repeated on three lines of the same query is one suspect, so the
  // list stays a list of different explanations.
  const collapsed = new Map<string, { entry: ScoredFinding; findingIds: string[] }>();
  for (const entry of scored) {
    const key = `${entry.finding.ruleId}|${entry.finding.module}|${entry.finding.element ?? ""}`;
    const existing = collapsed.get(key);
    if (existing) {
      existing.findingIds.push(entry.finding.id);
      continue;
    }
    collapsed.set(key, { entry, findingIds: [entry.finding.id] });
  }

  const suspects: Suspect[] = [...collapsed.values()].slice(0, limit).map(({ entry, findingIds }, index) => {
    const ref: ElementRef = {
      module: entry.finding.module,
      element: entry.finding.element ?? entry.finding.module,
      kind: elementKind(graph, entry.finding),
    };
    const paths = entryPaths(graph, ref, 2);
    const trace: TraceHop[] =
      paths[0]?.hops.map((hop, i) =>
        i === paths[0].hops.length - 1
          ? { ...hop, node: entry.finding.node ?? hop.node, line: entry.finding.line ?? hop.line }
          : hop,
      ) ?? [
        {
          module: entry.finding.module,
          element: entry.finding.element ?? "",
          node: entry.finding.node,
          line: entry.finding.line,
          kind: entry.finding.category,
        },
      ];

    return {
      rank: index + 1,
      confidence: Math.min(99, Math.round(entry.confidence)),
      title: entry.finding.title,
      why: entry.why,
      module: entry.finding.module,
      element: entry.finding.element,
      node: entry.finding.node,
      line: entry.finding.line,
      category: entry.finding.category,
      severity: entry.finding.severity,
      snippet: entry.finding.snippet,
      trace,
      assumptions: assumptionsFor(entry, graph),
      verify:
        findingIds.length > 1
          ? [
              ...verificationFor(entry, graph),
              `The same defect was found ${findingIds.length} times in this element; fixing one occurrence is not enough.`,
            ]
          : verificationFor(entry, graph),
      findingIds,
    };
  });

  /* 5. say what was not readable, because that changes how much the ranking is worth */
  for (const mod of graph.modules) {
    if (!scopeModules.includes(mod.name)) continue;
    for (const gap of mod.extractionGaps) {
      notes.push(
        `${mod.name}: ${gap.area} could not be read (${gap.reason}), so a cause in that part of the module would not appear below.`,
      );
    }
  }
  if (suspects.length === 0) {
    notes.push(
      "No defect in the local audit matches this symptom in the modules searched. Either the cause is in a module that has not been synced, or it is a data or configuration problem rather than a code one.",
    );
  }
  if (classification.symptomClasses[0] === "Unknown") {
    notes.push(
      "None of the hub's symptom vocabulary matched the report, so ranking fell back to severity and name matching alone. Naming the screen, the action or the error text sharpens it considerably.",
    );
  }

  return {
    issue,
    symptomClasses: classification.symptomClasses,
    keywords: keywords.slice(0, 12).map((k) => k.term),
    scopeModules,
    entryPoints: entryPointHops.slice(0, 6),
    suspects,
    notes,
    aiTokensUsed: 0,
  };
}

/* ----------------------------------------------------------------- scoring */

interface ScoreContext {
  classification: ReturnType<typeof classify>;
  keywords: Keyword[];
  mentions: Mention[];
  reachable: Set<string>;
  scopeModules: string[];
  /** Modules the report names outright, which outrank the rest of the scope. */
  namedModules: string[];
  searchHits?: SearchHit[];
}

interface ScoredFinding {
  finding: Finding;
  confidence: number;
  why: string;
  reasons: string[];
}

function scoreFinding(finding: Finding, ctx: ScoreContext): ScoredFinding {
  const reasons: string[] = [];
  let score = 0;

  if (!ctx.scopeModules.includes(finding.module)) {
    return { finding, confidence: 0, why: "", reasons };
  }

  /* does this kind of defect produce this kind of symptom? The main symptom
     counts for much more than one the report only hinted at. */
  const prime = ctx.classification.primeRank.get(finding.ruleId);
  const byCategory = ctx.classification.categoryRank.get(finding.category);
  if (prime) {
    score += [30, 14, 8][prime.rank] ?? 8;
    reasons.push(`${finding.ruleId} is a known cause of a ${prime.symptom} symptom`);
  } else if (byCategory) {
    score += [14, 7, 4][byCategory.rank] ?? 4;
    reasons.push(`a ${finding.category} defect fits the ${byCategory.symptom} symptom`);
  } else {
    score -= 10;
  }

  score += SEVERITY_SCORE[finding.severity];

  if (ctx.namedModules.includes(finding.module)) {
    score += 20;
    reasons.push(`the report names ${finding.module}`);
  }

  /* is it where the report points? */
  const elementKey = `${finding.module}.${finding.element ?? ""}`.toLowerCase();
  const mention = ctx.mentions.find((m) => refKey(m.ref) === elementKey);
  if (mention) {
    // The mention's own score already separates an exact name match from a
    // partial one, so the bonus follows it instead of being flat.
    score += Math.min(22, mention.score * 1.6);
    reasons.push(`${finding.element}: ${mention.reason}`);
  } else if (ctx.reachable.has(elementKey)) {
    score += 12;
    reasons.push("it sits on a path reached from what the report names");
  } else if (ctx.mentions.some((m) => m.ref.module === finding.module)) {
    score += 6;
    reasons.push(`it is in ${finding.module}, which the report points at`);
  }

  /* do the report's own words appear in the finding? The element name is left
     out of this, because the mention bonus above already paid for it. */
  const haystack = [finding.title, finding.detail, finding.snippet ?? "", ...(finding.evidence ?? [])]
    .join(" ")
    .toLowerCase();
  let keywordHits = 0;
  const hitTerms: string[] = [];
  for (const keyword of ctx.keywords) {
    if (keyword.weight < 3) continue;
    if (!haystack.includes(keyword.term.toLowerCase())) continue;
    keywordHits += keyword.weight;
    hitTerms.push(keyword.term);
  }
  if (keywordHits > 0) {
    score += Math.min(18, keywordHits * 3);
    reasons.push(`matches "${hitTerms.slice(0, 3).join('", "')}" from the report`);
  }

  /* and does the finding describe what the user described? A report that says
     "delete" and "role" should reach a rule whose own words are delete and role. */
  const described = `${finding.title} ${finding.detail} ${finding.remediation}`.toLowerCase();
  const plainTerms = ctx.keywords
    .filter((k) => k.weight < 3 && k.term.length >= 4)
    .filter((k) => new RegExp(`\\b${k.term.toLowerCase()}`).test(described))
    .map((k) => k.term);
  if (plainTerms.length > 0) {
    score += Math.min(14, plainTerms.length * 3);
    reasons.push(`the rule is about ${plainTerms.slice(0, 3).join(", ")}, which the report describes`);
  }

  /* the full-text index agreeing is worth a nudge, not a verdict */
  const hit = ctx.searchHits?.find(
    (h) =>
      h.module === finding.module &&
      (!h.element || !finding.element || h.element.toLowerCase() === finding.element.toLowerCase()),
  );
  if (hit) {
    score += 8;
    reasons.push("the local text index ranks this element highly for the report's wording");
  }

  return {
    finding,
    confidence: Math.max(0, score),
    why: reasons.join("; ") || "severity only",
    reasons,
  };
}

/* ------------------------------------------------------------- model lookup */

/**
 * Modules the report names. An exact name beats a partial one: "Claims_IS"
 * names one module, while "claims" names every module in a Claims portfolio and
 * so says nothing about where to look.
 */
function namedModules(graph: TraceGraph, keywords: Keyword[]): { exact: string[]; partial: string[] } {
  const exact = new Set<string>();
  const partial = new Set<string>();

  for (const mod of graph.modules) {
    const name = mod.name.toLowerCase();
    const stripped = name.replace(/[^a-z0-9]/g, "");
    for (const keyword of keywords) {
      const term = keyword.term.toLowerCase();
      if (term.length < 4) continue;
      if (name === term || stripped === term.replace(/[^a-z0-9]/g, "")) exact.add(mod.name);
      else if (term.includes(name) || name.includes(term)) partial.add(mod.name);
    }
    if (mod.app && keywords.some((k) => k.term.toLowerCase() === mod.app?.toLowerCase())) {
      partial.add(mod.name);
    }
  }
  for (const name of exact) partial.delete(name);
  return { exact: [...exact], partial: [...partial] };
}

/** Elements whose name the report mentions, or which the text index surfaced. */
function mentionedElements(
  graph: TraceGraph,
  keywords: Keyword[],
  scopeModules: string[],
  searchHits?: SearchHit[],
): Mention[] {
  const mentions = new Map<string, Mention>();
  const inScope = new Set(scopeModules.map((m) => m.toLowerCase()));

  const consider = (ref: ElementRef, mod: OmlModule, score: number, reason: string) => {
    const key = refKey(ref);
    const existing = mentions.get(key);
    if (existing && existing.score >= score) return;
    mentions.set(key, { ref, module: mod, score, reason });
  };

  for (const [, element] of graph.elements) {
    if (!inScope.has(element.module.name.toLowerCase())) continue;
    const name = element.ref.element.toLowerCase();
    const spaced = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();

    for (const keyword of keywords) {
      const term = keyword.term.toLowerCase();
      if (term.length < 4) continue;
      if (name === term) {
        consider(element.ref, element.module, 10 + keyword.weight, `exact name match on "${keyword.term}"`);
      } else if (name.includes(term) || term.includes(name)) {
        consider(element.ref, element.module, 6 + keyword.weight, `name overlaps "${keyword.term}"`);
      } else if (spaced.includes(term)) {
        consider(element.ref, element.module, 4 + keyword.weight, `wording matches "${keyword.term}"`);
      }
    }
  }

  // Entities the report names bring in everything that touches them.
  for (const keyword of keywords) {
    const owner = graph.entityOwner.get(keyword.term.toLowerCase());
    if (!owner) continue;
    for (const mod of graph.modules) {
      if (!inScope.has(mod.name.toLowerCase())) continue;
      for (const action of mod.actions) {
        const touches = action.nodes.some((n) =>
          (n.entityOps ?? []).some((op) => op.entity.toLowerCase() === keyword.term.toLowerCase()),
        );
        if (!touches) continue;
        consider(
          { module: mod.name, element: action.name, kind: "Action" },
          mod,
          5 + keyword.weight,
          `touches the ${owner.entityName} entity named in the report`,
        );
      }
    }
  }

  for (const hit of searchHits ?? []) {
    if (!hit.element || !inScope.has(hit.module.toLowerCase())) continue;
    const ref = { module: hit.module, element: hit.element, kind: "Action" as const };
    const element = graph.elements.get(refKey(ref));
    if (!element) continue;
    consider(element.ref, element.module, 4, "surfaced by the local text index");
  }

  return [...mentions.values()].sort((a, b) => b.score - a.score);
}

/** Everything reachable from the mentioned elements, forwards and backwards. */
function reachableFrom(graph: TraceGraph, refs: ElementRef[]): Set<string> {
  const seen = new Set<string>();
  const stack = refs.map(refKey);

  while (stack.length > 0) {
    const key = stack.pop();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    for (const edge of graph.outgoing.get(key) ?? []) stack.push(refKey(edge.to));
    for (const edge of graph.incoming.get(key) ?? []) stack.push(refKey(edge.from));
  }
  return seen;
}

function elementKind(graph: TraceGraph, finding: Finding): ElementRef["kind"] {
  const element = graph.elements.get(
    `${finding.module}.${finding.element ?? ""}`.toLowerCase(),
  );
  return element?.screen?.kind ?? "Action";
}

/* ------------------------------------------------- assumptions and checks */

function assumptionsFor(entry: ScoredFinding, graph: TraceGraph): string[] {
  const { finding } = entry;
  const assumptions: string[] = [];
  const mod = graph.moduleByName.get(finding.module.toLowerCase());

  assumptions.push(
    `The symptom is caused by code, in the revision this cache holds (${mod?.name} r${mod?.revision ?? "?"}${
      mod?.lastModifiedAt ? `, last changed ${mod.lastModifiedAt.slice(0, 10)}` : ""
    }).`,
  );

  if (!entry.reasons.some((r) => r.startsWith("the report names"))) {
    assumptions.push(
      "The report does not name this element, so it was reached by following references rather than by being mentioned.",
    );
  }

  switch (finding.category) {
    case "SQL":
    case "Logic":
      assumptions.push(
        "The data volume in the failing environment is large enough for this to be noticeable; on a small dataset the same code looks fine.",
      );
      break;
    case "Security":
      assumptions.push(
        "The role assignment in the failing environment matches the model; a user granted a role directly in Users would not show up here.",
      );
      break;
    case "CSS":
      assumptions.push(
        "No later stylesheet or inline style overrides this rule at runtime; the hub sees the model's CSS, not the computed style in the browser.",
      );
      break;
    case "JavaScript":
      assumptions.push(
        "The script runs on the path the user took; a node behind a condition that was false would not have executed.",
      );
      break;
    default:
      break;
  }

  if (mod?.extractionGaps.length) {
    assumptions.push(
      `Part of ${mod.name} could not be read (${mod.extractionGaps[0].area}), so this is the best explanation among what was readable.`,
    );
  }
  if (mod && mod.sourceKind === "demo") {
    assumptions.push("This module came from the demo portfolio, not from a synced environment.");
  }

  return assumptions;
}

function verificationFor(entry: ScoredFinding, graph: TraceGraph): string[] {
  const { finding } = entry;
  const mod = graph.moduleByName.get(finding.module.toLowerCase());
  const where = `${finding.module}${finding.element ? ` › ${finding.element}` : ""}${
    finding.node ? ` › ${finding.node}` : ""
  }${finding.line ? ` (flow position ${finding.line})` : ""}`;
  const steps = [`Open ${where} and confirm the code still looks like the snippet above.`];

  switch (finding.category) {
    case "SQL":
      steps.push(
        mod?.platform === "ODC"
          ? "Run the statement against the ODC Aurora PostgreSQL database with production-like volume and read the plan (EXPLAIN ANALYZE)."
          : "Reproduce the call and check Service Center › Monitoring › Slow Queries for this statement, then read its execution plan.",
      );
      break;
    case "Logic":
      steps.push(
        "Reproduce the user's action with the browser's network panel open and count the requests, or watch the action's duration in the platform's monitoring.",
      );
      break;
    case "Security":
      steps.push(
        "Try the same step as a user without the role (and signed out, if the screen is anonymous) and confirm whether it is refused.",
      );
      break;
    case "CSS":
      steps.push(
        "Open the screen at the width the user reported, inspect the element and check which rule wins in the computed styles.",
      );
      break;
    case "JavaScript":
      steps.push(
        "Reproduce with the browser console open and confirm the error, then check whether this script ran on that path.",
      );
      break;
    case "WhatIMissed":
      steps.push("Confirm with the business whether the missing behaviour is actually required here.");
      break;
    case "Architecture":
      steps.push(
        "Check the module's references in Service Center (O11) or the app's dependencies (ODC) to confirm the reference is really there.",
      );
      break;
    case "Extraction":
      steps.push("Re-sync the module so the audit can read the part it had to skip, then re-run this investigation.");
      break;
  }

  steps.push(
    `If that is not it, rule it out explicitly and re-run the investigation with the detail you learned added to the report.`,
  );
  return steps;
}

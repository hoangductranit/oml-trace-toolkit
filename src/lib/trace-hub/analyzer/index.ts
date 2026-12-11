import type { Finding, FindingCategory, Portfolio, Severity } from "../types";
import { buildGraph, type TraceGraph } from "../graph";
import { normalizePortfolio } from "../model";
import { sortFindings } from "./finding";
import { architectureRules } from "./rules/architecture";
import { codeRules } from "./rules/code";
import { extractionRules } from "./rules/extraction";
import { logicRules } from "./rules/logic";
import { securityRules } from "./rules/security";
import { whatIMissedRules } from "./rules/what-i-missed";

export * from "./catalog";
export { sortFindings } from "./finding";

export interface AnalysisResult {
  portfolioId: string;
  generatedAt: string;
  findings: Finding[];
  bySeverity: Record<Severity, number>;
  byCategory: Record<FindingCategory, number>;
  /** Modules the audit actually read, so a partial sync is visible in the result. */
  modulesAnalyzed: string[];
  /** The audit is pure pattern matching over the local cache. */
  aiTokensUsed: 0;
}

const RULE_SETS: ((graph: TraceGraph) => Finding[])[] = [
  architectureRules,
  logicRules,
  codeRules,
  securityRules,
  whatIMissedRules,
  extractionRules,
];

export function analyzeGraph(graph: TraceGraph): AnalysisResult {
  // Two rules can land on the same line of the same node; the id is the identity
  // of the defect, so the first one wins and the report stays countable.
  const unique = new Map<string, Finding>();
  for (const finding of RULE_SETS.flatMap((run) => run(graph))) {
    if (!unique.has(finding.id)) unique.set(finding.id, finding);
  }
  const findings = sortFindings([...unique.values()]);

  const bySeverity: Record<Severity, number> = { Critical: 0, High: 0, Medium: 0, Low: 0 };
  const byCategory: Record<FindingCategory, number> = {
    Architecture: 0,
    Logic: 0,
    SQL: 0,
    CSS: 0,
    JavaScript: 0,
    Security: 0,
    WhatIMissed: 0,
    Extraction: 0,
  };
  for (const finding of findings) {
    bySeverity[finding.severity]++;
    byCategory[finding.category]++;
  }

  return {
    portfolioId: graph.portfolio.id,
    generatedAt: new Date().toISOString(),
    findings,
    bySeverity,
    byCategory,
    modulesAnalyzed: graph.modules.map((m) => m.name),
    aiTokensUsed: 0,
  };
}

export function analyzePortfolio(portfolio: Portfolio): AnalysisResult {
  return analyzeGraph(buildGraph(normalizePortfolio(portfolio)));
}

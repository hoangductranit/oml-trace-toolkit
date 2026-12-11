import { describe, expect, it } from "vitest";
import { analyzePortfolio, RULE_BY_ID, RULE_CATALOG } from "@/lib/trace-hub/analyzer";
import { demoPortfolio } from "@/lib/trace-hub/demo/portfolio";
import type { Finding } from "@/lib/trace-hub/types";

const analysis = analyzePortfolio(demoPortfolio());
const byRule = (ruleId: string): Finding[] =>
  analysis.findings.filter((finding) => finding.ruleId === ruleId);

describe("the audit", () => {
  it("spends no tokens", () => {
    expect(analysis.aiTokensUsed).toBe(0);
  });

  it("only reports rules that exist in the catalog", () => {
    const unknown = analysis.findings.filter((finding) => !RULE_BY_ID.has(finding.ruleId));
    expect(unknown.map((finding) => finding.ruleId)).toEqual([]);
  });

  it("gives every finding a unique id", () => {
    const ids = analysis.findings.map((finding) => finding.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("names and grades every rule it ships", () => {
    for (const rule of RULE_CATALOG) {
      expect(rule.title.length, rule.id).toBeGreaterThan(0);
      expect(["Critical", "High", "Medium", "Low"], rule.id).toContain(rule.severity);
    }
  });

  it("explains every finding it reports and says how to fix it", () => {
    for (const finding of analysis.findings) {
      expect(finding.detail.length, finding.ruleId).toBeGreaterThan(0);
      expect(finding.remediation.length, finding.ruleId).toBeGreaterThan(0);
    }
  });

  it("covers every category the hub advertises", () => {
    for (const category of [
      "Architecture",
      "Logic",
      "SQL",
      "CSS",
      "JavaScript",
      "Security",
      "WhatIMissed",
      "Extraction",
    ] as const) {
      expect(analysis.byCategory[category], category).toBeGreaterThan(0);
    }
  });

  it("sorts the worst findings first", () => {
    expect(analysis.findings[0].severity).toBe("Critical");
  });
});

describe("the rules that make the demo portfolio defective", () => {
  it("catches the cross-platform reference between ODC and O11", () => {
    expect(byRule("ARCH005").map((finding) => finding.module)).toContain("ClaimsPortal");
  });

  it("catches the reference cycle between the Core and Orchestration modules", () => {
    const cycle = byRule("ARCH002")[0];
    expect(cycle.title).toMatch(/Claims_CS/);
    expect(cycle.title).toMatch(/Claims_CW/);
  });

  it("catches the Expand Inline parameter in the delete query", () => {
    const sql = byRule("SQL001")[0];
    expect(sql.module).toBe("Claims_CS");
    expect(sql.severity).toBe("Critical");
  });

  it("catches the query inside a loop", () => {
    expect(byRule("LOG001").map((finding) => finding.element)).toContain("GetClaimDashboard");
  });

  it("catches an aggregate with no record limit", () => {
    expect(byRule("LOG002").length).toBeGreaterThan(0);
  });

  it("catches the anonymous screen that writes data", () => {
    const screens = byRule("SEC002").map((finding) => finding.element);
    expect(screens).toContain("ClaimList");
    expect(screens).toContain("MyClaims");
  });

  it("catches a delete that no path checks a role for", () => {
    expect(byRule("SEC005").length).toBeGreaterThan(0);
  });

  it("catches the clear-text credential in a setting", () => {
    expect(byRule("SEC004").map((finding) => finding.element)).toContain("CreditBureauApiKey");
  });

  it("catches the exposed REST endpoints without authentication", () => {
    expect(byRule("SEC003").length).toBeGreaterThan(1);
  });

  it("catches eval and innerHTML inside the module's JavaScript", () => {
    expect(byRule("JS001").length).toBeGreaterThan(0);
    expect(byRule("JS002").length).toBeGreaterThan(0);
  });

  it("catches an API key committed into client script", () => {
    expect(byRule("JS003").length).toBeGreaterThan(0);
  });

  it("catches !important and hard-coded colours in the theme CSS", () => {
    expect(byRule("CSS001").length).toBeGreaterThan(0);
    expect(byRule("CSS002").length).toBeGreaterThan(0);
  });

  it("flags T-SQL written against an ODC app, which runs on PostgreSQL", () => {
    const tsql = analysis.findings.filter(
      (finding) => finding.module === "ClaimsPortal" && finding.category === "SQL",
    );
    expect(tsql.length).toBeGreaterThan(0);
  });

  it("flags a foreign key with no index", () => {
    expect(byRule("MISS008").length).toBeGreaterThan(0);
  });

  it("reports what it could not read instead of guessing", () => {
    const gaps = byRule("EXT001");
    expect(gaps.map((finding) => finding.module)).toContain("Claims_CS");
    expect(gaps.every((finding) => finding.remediation.length > 0)).toBe(true);
  });
});

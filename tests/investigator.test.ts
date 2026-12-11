import { describe, expect, it } from "vitest";
import { investigate } from "@/lib/trace-hub/investigator";
import { classify, keywordsOf } from "@/lib/trace-hub/investigator/classify";
import { demoPortfolio } from "@/lib/trace-hub/demo/portfolio";

const portfolio = demoPortfolio();
const ask = (issue: string) => investigate(portfolio, { issue, limit: 8 });
const ruleIds = (issue: string) => ask(issue).suspects.map((suspect) => suspect.title);

describe("reading the report", () => {
  it("picks the symptom out of plain words", () => {
    expect(classify("users without a role can delete a claim").symptomClasses).toContain("Security");
    expect(classify("the screen takes 40 seconds to open").symptomClasses).toContain("Performance");
    expect(classify("the column is cut off on mobile").symptomClasses).toContain("Css");
  });

  it("keeps the words that identify an element and drops filler", () => {
    const keywords = keywordsOf('the "DeleteClaim" action fails for Claimant records');
    expect(keywords.map((keyword) => keyword.term)).toContain("deleteclaim");
    expect(keywords.map((keyword) => keyword.term)).not.toContain("the");
  });

  it("asks for more words when the report is too short to act on", () => {
    const result = ask("broken");
    expect(result.suspects).toEqual([]);
    expect(result.notes.join(" ")).toMatch(/sentence|describe|more/i);
  });
});

describe("ranking suspects across modules", () => {
  it("spends no tokens", () => {
    expect(ask("deleting a claim removes the claimant too").aiTokensUsed).toBe(0);
  });

  it("puts the security cause first for an access-control report", () => {
    const result = ask(
      "Deleting a claim also removes the claimant, and the delete button is reachable without a role.",
    );
    expect(result.symptomClasses).toContain("Security");
    expect(result.suspects[0].category).toBe("Security");
    expect(result.suspects[0].confidence).toBeGreaterThan(70);
  });

  it("puts the query causes first for a slowness report", () => {
    const result = ask(
      "The claim list takes 40 seconds to open after we loaded last year's data, and the dashboard times out.",
    );
    expect(result.symptomClasses).toContain("Performance");
    expect(["SQL", "Logic"]).toContain(result.suspects[0].category);
  });

  it("puts the styling causes first for a layout report", () => {
    const result = ask("The amount column is cut off on mobile and the status colour is wrong in dark mode.");
    expect(["CSS", "JavaScript"]).toContain(result.suspects[0].category);
  });

  it("explains itself, states its assumptions and says how to confirm them", () => {
    const suspect = ask("deleting a claim also deletes the claimant").suspects[0];
    expect(suspect.why.length).toBeGreaterThan(20);
    expect(suspect.assumptions.length).toBeGreaterThan(0);
    expect(suspect.verify.length).toBeGreaterThan(0);
  });

  it("traces the cross-module path that reaches the suspect", () => {
    const result = ask("users without a role can delete a claim from the claim list");
    const traced = result.suspects.find((suspect) => suspect.trace.length > 1);
    expect(traced).toBeDefined();
    const modules = new Set(traced!.trace.map((hop) => hop.module));
    expect(modules.size).toBeGreaterThan(1);
  });

  it("says which parts of the model it could not read", () => {
    const result = ask("the claim screen renders the wrong widgets for an adjuster");
    expect(result.notes.join(" ")).toMatch(/could not be read/i);
  });

  it("ranks the module the report names above the rest", () => {
    const result = ask("the Claims_IS integration sends the credit bureau key in clear text");
    expect(result.suspects[0].module).toBe("Claims_IS");
  });

  it("is deterministic: the same report gives the same ranking", () => {
    const issue = "deleting a claim also removes the claimant and nothing checks the role";
    expect(ruleIds(issue)).toEqual(ruleIds(issue));
  });
});

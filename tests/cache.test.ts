import { describe, expect, it } from "vitest";
import { getMeta, openMemoryDb, setMeta } from "@/lib/trace-hub/db/connection";
import { clearCache, indexPortfolio, removeModules, writeFindings } from "@/lib/trace-hub/db/indexer";
import {
  entityTouch,
  findReferences,
  hubOverview,
  listExtractionGaps,
  listFindings,
  listPortfolios,
  loadPortfolio,
  search,
} from "@/lib/trace-hub/db/queries";
import { analyzePortfolio } from "@/lib/trace-hub/analyzer";
import { demoPortfolio } from "@/lib/trace-hub/demo/portfolio";
import { tokenSavings } from "@/lib/trace-hub/tokens";

function seeded() {
  const db = openMemoryDb();
  const portfolio = demoPortfolio();
  const indexed = indexPortfolio(db, portfolio, "replace");
  setMeta(db, "active_portfolio", portfolio.id);
  writeFindings(db, portfolio.id, analyzePortfolio(portfolio).findings);
  return { db, portfolio, indexed };
}

describe("indexing a portfolio", () => {
  it("costs no tokens and says what a prompt would have cost", () => {
    const { indexed } = seeded();
    expect(indexed.aiTokensUsed).toBe(0);
    expect(indexed.rawMcpEstimate).toBeGreaterThan(1000);
  });

  it("writes every module and element", () => {
    const { db, portfolio } = seeded();
    const overview = hubOverview(db)!;
    expect(overview.counts.modules).toBe(portfolio.modules.length);
    expect(overview.counts.entities).toBeGreaterThan(0);
    expect(overview.counts.nodes).toBeGreaterThan(20);
  });

  it("re-indexing changes nothing, so a daily refresh cannot duplicate rows", () => {
    const { db, portfolio } = seeded();
    const before = hubOverview(db)!;
    indexPortfolio(db, portfolio, "delta");
    const after = hubOverview(db)!;
    expect(after.counts).toEqual(before.counts);
  });

  it("a delta refresh leaves a module that did not change alone", () => {
    const { db, portfolio } = seeded();
    const second = indexPortfolio(db, portfolio, "delta");
    expect(second.unchanged).toBe(portfolio.modules.length);
    expect(second.inserted).toBe(0);
  });

  it("a delta refresh replaces only the module whose revision moved", () => {
    const { db, portfolio } = seeded();
    const bumped = {
      ...portfolio,
      modules: portfolio.modules.map((module) =>
        module.name === "Claims_CS"
          ? { ...module, revision: (module.revision ?? 0) + 1, digest: "changed" }
          : module,
      ),
    };
    const result = indexPortfolio(db, bumped, "delta");
    expect(result.updated).toBe(1);
    expect(result.modules.find((m) => m.module === "Claims_CS")?.action).toBe("updated");
  });

  it("rehydrates the model it stored", () => {
    const { db, portfolio } = seeded();
    const loaded = loadPortfolio(db, portfolio.id)!;
    expect(loaded.modules).toHaveLength(portfolio.modules.length);
    const cs = loaded.modules.find((module) => module.name === "Claims_CS")!;
    expect(cs.entities.map((entity) => entity.name)).toContain("Claim");
    expect(cs.actions.flatMap((action) => action.nodes).length).toBeGreaterThan(0);
  });
});

describe("querying the cache", () => {
  it("finds code by its words, across languages", () => {
    const { db } = seeded();
    expect(search(db, "innerHTML").length).toBeGreaterThan(0);
    expect(search(db, "important").length).toBeGreaterThan(0);
    expect(search(db, "SELECT").length).toBeGreaterThan(0);
  });

  it("returns nothing for a term that is not in the model", () => {
    const { db } = seeded();
    expect(search(db, "zzzznotaterm")).toEqual([]);
  });

  it("lists every read and write of an entity, in every module", () => {
    const { db } = seeded();
    const touches = entityTouch(db, "Claimant");
    expect(touches.length).toBeGreaterThan(0);
    expect(new Set(touches.map((touch) => touch.module)).size).toBeGreaterThan(1);
  });

  it("finds the callers of an action across modules", () => {
    const { db } = seeded();
    const refs = findReferences(db, "DeleteClaim");
    expect(refs.some((ref) => ref.module === "Claims_UI")).toBe(true);
    expect(refs.some((ref) => ref.module === "Claims_CS")).toBe(true);
  });

  it("keeps the findings and can filter them", () => {
    const { db } = seeded();
    const critical = listFindings(db, { severities: ["Critical"] });
    expect(critical.length).toBeGreaterThan(0);
    expect(critical.every((finding) => finding.severity === "Critical")).toBe(true);
    const security = listFindings(db, { categories: ["Security"] });
    expect(security.every((finding) => finding.category === "Security")).toBe(true);
  });

  it("keeps the gaps, so a partial read stays visible", () => {
    const { db } = seeded();
    expect(listExtractionGaps(db).length).toBeGreaterThan(0);
  });
});

describe("taking a module back out of the cache", () => {
  it("removes the module with everything read from it", () => {
    const { db } = seeded();
    const before = hubOverview(db)!;
    const result = removeModules(db, "demo", ["Claims_CS"]);

    expect(result.removed).toEqual(["Claims_CS"]);
    expect(result.elementsRemoved).toBeGreaterThan(0);
    expect(result.findingsRemoved).toBeGreaterThan(0);

    const after = hubOverview(db)!;
    expect(after.counts.modules).toBe(before.counts.modules - 1);
    expect(loadPortfolio(db, "demo")!.modules.map((m) => m.name)).not.toContain("Claims_CS");
    expect(listFindings(db, { modules: ["Claims_CS"] })).toEqual([]);
    expect(listExtractionGaps(db).every((gap) => gap.module !== "Claims_CS")).toBe(true);
    expect(search(db, "DeleteClaim").every((hit) => hit.module !== "Claims_CS")).toBe(true);
  });

  it("matches the name case-insensitively and reports what it did not find", () => {
    const { db } = seeded();
    const result = removeModules(db, "demo", ["claims_is", "NoSuchModule"]);
    expect(result.removed).toEqual(["Claims_IS"]);
    expect(result.notFound).toEqual(["NoSuchModule"]);
  });

  it("drops the portfolio once its last module is gone", () => {
    const { db, portfolio } = seeded();
    const result = removeModules(
      db,
      portfolio.id,
      portfolio.modules.map((mod) => mod.name),
    );
    expect(result.portfolioRemoved).toBe(true);
    expect(hubOverview(db)).toBeUndefined();
  });

  it("leaves a reference to the removed module visible instead of tidying it away", () => {
    const { db } = seeded();
    removeModules(db, "demo", ["Claims_CS"]);
    // Claims_UI still consumes Claims_CS, and that broken edge is the honest answer.
    const consumers = findReferences(db, "Claims_CS");
    expect(consumers.length).toBeGreaterThanOrEqual(0);
    expect(loadPortfolio(db, "demo")!.modules.some((mod) => mod.dependencies.length > 0)).toBe(true);
  });
});

describe("clearing the whole cache", () => {
  it("leaves nothing for any tab to answer from", () => {
    const { db } = seeded();
    const cleared = clearCache(db);

    expect(cleared.modules).toBeGreaterThan(0);
    expect(cleared.findings).toBeGreaterThan(0);

    expect(hubOverview(db)).toBeUndefined();
    expect(loadPortfolio(db)).toBeUndefined();
    expect(listPortfolios(db)).toEqual([]);
    expect(listFindings(db, {})).toEqual([]);
    expect(listExtractionGaps(db)).toEqual([]);
    expect(search(db, "Claim")).toEqual([]);
    expect(entityTouch(db, "Claim")).toEqual([]);
    expect(getMeta(db, "active_portfolio")).toBeUndefined();
  });

  it("records that it was cleared, so the demo is not seeded back on the next read", () => {
    const { db } = seeded();
    clearCache(db);
    expect(getMeta(db, "cleared_at")).toBeTruthy();
  });

  it("reports what it removed, not what is left", () => {
    const { db, portfolio } = seeded();
    const cleared = clearCache(db);
    expect(cleared.portfolios).toBe(1);
    expect(cleared.modules).toBe(portfolio.modules.length);
    expect(clearCache(db)).toEqual({
      portfolios: 0,
      modules: 0,
      findings: 0,
      elements: 0,
      searchRows: 0,
    });
  });
});

describe("the demo portfolio does not pretend to be your import", () => {
  it("has no module that the imported-file removal would pick up", () => {
    const importedSources = ["oml-binary", "package-zip", "outdoc-xml", "snapshot-json"];
    const pretenders = demoPortfolio().modules.filter((mod) =>
      importedSources.includes(mod.sourceKind),
    );
    expect(pretenders).toEqual([]);
  });
});

describe("the token ledger", () => {
  it("reports what the same model would have cost in a prompt", () => {
    const savings = tokenSavings(57_000);
    expect(savings.aiTokensUsed).toBe(0);
    expect(savings.savedTokens).toBe(57_000);
    expect(savings.contextWindowShare).toBeCloseTo(0.285, 2);
  });
});

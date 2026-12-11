import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Connector, ConnectionProfile, ConnectorContext } from "@/lib/trace-hub/connectors/types";
import { emptyPortfolio, matchesInclude } from "@/lib/trace-hub/connectors/types";
import { emptyModule } from "@/lib/trace-hub/parsers/module-shell";
import type { ModuleDependency, OmlModule } from "@/lib/trace-hub/types";

/**
 * Picking what to sync, and pulling in what the picked apps reference.
 *
 * A fake connection stands in for a tenant so the rounds can be watched without
 * a network: Enrolment references Billing, Billing references Shared, and
 * Shared references a platform library the listing does not offer.
 */
let dir: string;

const TENANT: Record<string, string[]> = {
  Enrolment: ["Billing"],
  Billing: ["Shared"],
  Shared: ["OutSystemsUI"],
  Payroll: [],
};

function moduleFor(name: string): OmlModule {
  const dependencies: ModuleDependency[] = (TENANT[name] ?? []).map((module) => ({
    module,
    elements: [],
    kind: "Mixed",
  }));
  return { ...emptyModule({ key: name, name, platform: "ODC", sourceKind: "odc-mcp" }), dependencies };
}

/** Every fetch this connector served, so a test can see the rounds. */
const calls: (string[] | undefined)[] = [];

const fake: Connector = {
  kind: "odc-mcp",
  label: "fake tenant",
  depth: "names only",
  requiredSecrets: [],
  async listAssets() {
    return {
      assets: Object.keys(TENANT).map((name) => ({
        key: name,
        name,
        platform: "ODC" as const,
        kind: "App (web)",
      })),
      notes: ["4 app(s)."],
      warnings: [],
    };
  },
  async fetchPortfolio(profile: ConnectionProfile, ctx: ConnectorContext) {
    calls.push(ctx.include);
    const names = Object.keys(TENANT).filter((name) =>
      matchesInclude(name, ctx.include, ctx.includeMatch),
    );
    return {
      portfolio: emptyPortfolio(profile, names.map(moduleFor)),
      notes: [`read ${names.join(", ") || "nothing"}`],
      warnings: [],
    };
  },
};

const profile: ConnectionProfile = {
  id: "fake-1",
  label: "fake tenant",
  platform: "ODC",
  kind: "odc-mcp",
  portfolioId: "fake",
  host: "fake.outsystems.dev",
  createdAt: new Date().toISOString(),
};

async function connectors() {
  return import("@/lib/trace-hub/connectors");
}

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "hub-scope-"));
  process.env.TRACE_HUB_DIR = dir;
  calls.length = 0;
  const { CONNECTORS } = await connectors();
  const index = CONNECTORS.findIndex((c) => c.kind === "odc-mcp");
  CONNECTORS[index] = fake;
});

afterEach(() => {
  delete process.env.TRACE_HUB_DIR;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("choosing what a sync reads", () => {
  it("lists what is there without reading any of it", async () => {
    const { listAssets } = await connectors();
    const catalog = await listAssets(profile);
    expect(catalog?.assets.map((a) => a.name)).toEqual(["Enrolment", "Billing", "Shared", "Payroll"]);
    expect(calls).toEqual([]);
  });

  it("reads only the chosen app when references are declined", async () => {
    const { syncProfile } = await connectors();
    const result = await syncProfile(profile, { include: ["Enrolment"] });
    expect(result.portfolio.modules.map((m) => m.name)).toEqual(["Enrolment"]);
    expect(calls).toEqual([["Enrolment"]]);
  });

  it("follows references outward from the chosen app", async () => {
    const { syncProfile } = await connectors();
    const result = await syncProfile(profile, {
      include: ["Enrolment"],
      withDependencies: true,
    });
    expect(result.portfolio.modules.map((m) => m.name).sort()).toEqual([
      "Billing",
      "Enrolment",
      "Shared",
    ]);
    // Payroll is in the tenant and references nothing that was chosen, so it
    // stays out: that is the whole point of picking.
    expect(result.portfolio.modules.some((m) => m.name === "Payroll")).toBe(false);
    expect(result.notes.some((note) => /added Billing/.test(note))).toBe(true);
  });

  it("stops at the round limit instead of walking a whole tenant", async () => {
    const { syncProfile } = await connectors();
    const result = await syncProfile(profile, {
      include: ["Enrolment"],
      withDependencies: true,
      maxRounds: 1,
    });
    expect(result.portfolio.modules.map((m) => m.name)).toEqual(["Enrolment", "Billing"]);
  });

  it("says which references it could not read rather than hiding them", async () => {
    const { syncProfile } = await connectors();
    const result = await syncProfile(profile, {
      include: ["Shared"],
      withDependencies: true,
    });
    expect(result.warnings.join(" ")).toContain("OutSystemsUI");
    expect(result.warnings.join(" ")).toContain("Referenced but not read");
  });

  it("reads everything when nothing was picked, as before", async () => {
    const { syncProfile } = await connectors();
    const result = await syncProfile(profile, { withDependencies: true });
    expect(result.portfolio.modules).toHaveLength(4);
    expect(calls).toEqual([undefined]);
  });

  it("takes a chosen name as that name, not as a prefix", async () => {
    const { syncProfile } = await connectors();
    TENANT.EnrolmentBilling = [];
    try {
      const result = await syncProfile(profile, { include: ["Enrolment"] });
      expect(result.portfolio.modules.map((m) => m.name)).toEqual(["Enrolment"]);
    } finally {
      delete TENANT.EnrolmentBilling;
    }
  });

  it("still takes a prefix when a connection asks for one", async () => {
    const { syncProfile } = await connectors();
    TENANT.EnrolmentBilling = [];
    try {
      const result = await syncProfile(profile, {
        include: ["Enrol"],
        includeMatch: "substring",
      });
      expect(result.portfolio.modules.map((m) => m.name).sort()).toEqual([
        "Enrolment",
        "EnrolmentBilling",
      ]);
    } finally {
      delete TENANT.EnrolmentBilling;
    }
  });

  it("records the narrowed sync on the connection", async () => {
    const { syncProfile, loadProfiles } = await connectors();
    await syncProfile(profile, { include: ["Payroll"], withDependencies: true });
    const saved = loadProfiles().find((p) => p.id === profile.id);
    expect(saved?.lastSyncModules).toBe(1);
    expect(saved?.lastSyncAt).toBeTruthy();
  });
});

import { describe, expect, it } from "vitest";
import { analyzePortfolio, RULE_BY_ID } from "@/lib/trace-hub/analyzer";
import { demoPortfolio } from "@/lib/trace-hub/demo/portfolio";
import { odcLayerFor } from "@/lib/trace-hub/parsers/module-shell";
import { referenceIsWrongWay } from "@/lib/trace-hub/graph";
import type { LayerRole, ModuleKind, OmlModule, Portfolio } from "@/lib/trace-hub/types";

/**
 * Two platforms, two architecture models.
 *
 * OutSystems 11 follows the Architecture Canvas, so the layer rules apply to it.
 * ODC has apps and libraries instead: consuming a library is the strong
 * dependency it is designed around, and two apps are meant to stay loosely
 * coupled. These tests pin both halves, including that neither model is ever
 * applied to the other platform.
 */
const CANVAS_RULES = ["ARCH001", "ARCH003", "ARCH004", "ARCH007", "ARCH010", "ARCH013"];

function odcModule(
  name: string,
  kind: ModuleKind,
  overrides: Partial<OmlModule> = {},
): OmlModule {
  return {
    key: name,
    name,
    displayName: name,
    platform: "ODC",
    kind,
    layer: odcLayerFor(kind),
    sourceKind: "odc-mcp",
    extractionGaps: [],
    dependencies: [],
    entities: [],
    structures: [],
    screens: [],
    actions: [],
    roles: [],
    restEndpoints: [],
    settings: [],
    codeFragments: [],
    ...overrides,
  };
}

function portfolioOf(modules: OmlModule[]): Portfolio {
  return {
    id: "odc",
    name: "ODC tenant",
    syncedAt: new Date().toISOString(),
    environment: { platform: "ODC", host: "tenant.outsystems.dev" },
    modules,
  };
}

const rulesOf = (portfolio: Portfolio) =>
  analyzePortfolio(portfolio).findings.map((finding) => `${finding.ruleId}:${finding.module}`);

describe("ODC is judged as apps and libraries, not as a Canvas", () => {
  it("never reports a Canvas finding against an ODC asset", () => {
    const analysis = analyzePortfolio(demoPortfolio());
    const odcAssets = new Set(
      demoPortfolio()
        .modules.filter((mod) => mod.platform === "ODC")
        .map((mod) => mod.name),
    );
    const canvasOnOdc = analysis.findings.filter(
      (finding) => CANVAS_RULES.includes(finding.ruleId) && odcAssets.has(finding.module),
    );
    expect(canvasOnOdc).toEqual([]);
  });

  it("still applies the Canvas to OutSystems 11", () => {
    const fired = new Set(
      analyzePortfolio(demoPortfolio())
        .findings.filter((finding) => CANVAS_RULES.includes(finding.ruleId))
        .map((finding) => finding.ruleId),
    );
    expect(fired.size).toBeGreaterThan(0);
  });

  it("does not ask an ODC asset which layer it is in", () => {
    // ARCH004 is the Canvas rule that fires on an unknown layer, and an ODC
    // asset has no layer to know, so naming it badly must change nothing.
    const portfolio = portfolioOf([
      odcModule("SomethingOdd", "ODCApp", { layer: "Unknown" }),
      odcModule("Also_CS", "ODCApp", { layer: "Unknown" }),
    ]);
    expect(rulesOf(portfolio).filter((row) => row.startsWith("ARCH004"))).toEqual([]);
  });

  it("reads an ODC asset's role from its kind, never from its name", () => {
    expect(odcLayerFor("ODCApp")).toBe("App");
    expect(odcLayerFor("ODCMobileApp")).toBe("App");
    expect(odcLayerFor("ODCAgenticApp")).toBe("App");
    expect(odcLayerFor("ODCLibrary")).toBe("Library");
    expect(odcLayerFor("ODCMobileLibrary")).toBe("Library");
  });
});

describe("app to app stays loose", () => {
  it("reports one app consuming another app's elements", () => {
    const portfolio = portfolioOf([
      odcModule("Workbench", "ODCApp", {
        dependencies: [{ module: "Portal", elements: ["PortalClaim"], kind: "Entity" }],
      }),
      odcModule("Portal", "ODCApp", {
        screens: [{ name: "Home", kind: "Screen", roles: ["Claimant"], widgets: [], aggregates: [], actions: [] }],
      }),
    ]);
    const finding = analyzePortfolio(portfolio).findings.find((f) => f.ruleId === "ODC001");
    expect(finding?.module).toBe("Workbench");
    expect(finding?.severity).toBe("High");
    expect(finding?.detail).toContain("loosely coupled");
    expect(finding?.remediation).toMatch(/library|REST|event/);
  });

  it("says nothing when the two apps are not coupled at all", () => {
    const portfolio = portfolioOf([
      odcModule("Workbench", "ODCApp", {
        screens: [{ name: "Work", kind: "Screen", roles: ["Adjuster"], widgets: [], aggregates: [], actions: [] }],
      }),
      odcModule("Portal", "ODCApp", {
        screens: [{ name: "Home", kind: "Screen", roles: ["Claimant"], widgets: [], aggregates: [], actions: [] }],
      }),
    ]);
    expect(rulesOf(portfolio).filter((row) => row.startsWith("ODC00"))).toEqual([]);
  });
});

describe("app to library is the strong dependency, on purpose", () => {
  const library = odcModule("Shared_LIB", "ODCLibrary", {
    entities: [
      {
        name: "Country",
        isPublic: true,
        exposeReadOnly: true,
        attributes: [{ name: "Id", dataType: "Long Integer", isIdentifier: true }],
        indexes: [],
        foreignKeys: [],
      },
    ],
  });
  const consumer = (name: string) =>
    odcModule(name, "ODCApp", {
      dependencies: [{ module: "Shared_LIB", elements: ["Country"], kind: "Entity" }],
      screens: [{ name: `${name}Home`, kind: "Screen", roles: ["User"], widgets: [], aggregates: [], actions: [] }],
    });

  it("does not complain about one app consuming a library", () => {
    const rules = rulesOf(portfolioOf([library, consumer("Portal")]));
    expect(rules.filter((row) => row.startsWith("ODC"))).toEqual([]);
  });

  it("names the cost once several apps share the library's data model", () => {
    const finding = analyzePortfolio(
      portfolioOf([library, consumer("Portal"), consumer("Workbench")]),
    ).findings.find((f) => f.ruleId === "ODC003");
    expect(finding?.module).toBe("Shared_LIB");
    expect(finding?.evidence).toEqual(["Portal", "Workbench"]);
    expect(finding?.detail).toContain("strong dependency by design");
  });

  it("refuses the dependency the other way round", () => {
    const finding = analyzePortfolio(
      portfolioOf([
        odcModule("Shared_LIB", "ODCLibrary", {
          dependencies: [{ module: "Portal", elements: ["PortalClaim"], kind: "Entity" }],
        }),
        odcModule("Portal", "ODCApp", {
          screens: [{ name: "Home", kind: "Screen", roles: ["Claimant"], widgets: [], aggregates: [], actions: [] }],
        }),
      ]),
    ).findings.find((f) => f.ruleId === "ODC002");
    expect(finding?.severity).toBe("Critical");
    expect(finding?.module).toBe("Shared_LIB");
  });

  it("spots an app that is really a library", () => {
    const finding = analyzePortfolio(
      portfolioOf([
        odcModule("ClaimLogic", "ODCApp", {
          actions: [{ name: "Price", kind: "Server", isPublic: true, parameters: [], variables: [], nodes: [] }],
        }),
        odcModule("Portal", "ODCApp", {
          dependencies: [{ module: "ClaimLogic", elements: ["Price"], kind: "Action" }],
        }),
      ]),
    ).findings.find((f) => f.ruleId === "ODC004");
    expect(finding?.module).toBe("ClaimLogic");
    expect(finding?.remediation).toContain("library");
  });

  it("spots a mobile library consumed by something that is not a mobile app", () => {
    const portfolio = portfolioOf([
      odcModule("SharedMobile_LIB", "ODCMobileLibrary"),
      odcModule("WebPortal", "ODCApp", {
        dependencies: [{ module: "SharedMobile_LIB", elements: ["Scanner"], kind: "Block" }],
      }),
      odcModule("FieldApp", "ODCMobileApp", {
        dependencies: [{ module: "SharedMobile_LIB", elements: ["Scanner"], kind: "Block" }],
      }),
    ]);
    const fired = analyzePortfolio(portfolio).findings.filter((f) => f.ruleId === "ODC005");
    expect(fired.map((f) => f.module)).toEqual(["WebPortal"]);
  });
});

describe("which way a reference is allowed to point", () => {
  const o11 = (layer: LayerRole) => ({ platform: "O11", kind: "Reactive", layer });

  it("calls a reference up the canvas wrong on O11", () => {
    expect(referenceIsWrongWay(o11("Core"), o11("Orchestration"))).toBe(true);
    expect(referenceIsWrongWay(o11("EndUser"), o11("Core"))).toBe(false);
  });

  it("calls an ODC app consuming a library right, and two apps wrong", () => {
    const app = { platform: "ODC", kind: "ODCApp", layer: "App" as const };
    const mobileApp = { platform: "ODC", kind: "ODCMobileApp", layer: "App" as const };
    const library = { platform: "ODC", kind: "ODCLibrary", layer: "Library" as const };

    expect(referenceIsWrongWay(app, library)).toBe(false);
    expect(referenceIsWrongWay(mobileApp, library)).toBe(false);
    expect(referenceIsWrongWay(app, mobileApp)).toBe(true);
    expect(referenceIsWrongWay(library, app)).toBe(true);
    expect(referenceIsWrongWay(library, library)).toBe(false);
  });

  it("calls any reference across the two platforms wrong", () => {
    expect(
      referenceIsWrongWay(
        { platform: "ODC", kind: "ODCApp", layer: "App" },
        { platform: "O11", kind: "Service", layer: "Core" },
      ),
    ).toBe(true);
  });
});

describe("the catalog tells the reader which model a rule belongs to", () => {
  it("marks the Canvas rules O11 and the app-and-library rules ODC", () => {
    for (const id of CANVAS_RULES) expect(RULE_BY_ID.get(id)?.platform, id).toBe("O11");
    for (const id of ["ODC001", "ODC002", "ODC003", "ODC004", "ODC005"]) {
      expect(RULE_BY_ID.get(id)?.platform, id).toBe("ODC");
      expect(RULE_BY_ID.get(id)?.category, id).toBe("Architecture");
    }
  });

  it("leaves the rules that hold on both platforms unmarked", () => {
    for (const id of ["ARCH002", "ARCH005", "ARCH006", "ARCH008", "ARCH015"]) {
      expect(RULE_BY_ID.get(id)?.platform, id).toBeUndefined();
    }
  });
});

import { describe, expect, it } from "vitest";
import { buildGraph, entryPaths, findCycles, layerRank, reachingScreens } from "@/lib/trace-hub/graph";
import { demoPortfolio } from "@/lib/trace-hub/demo/portfolio";

const graph = buildGraph(demoPortfolio());

describe("the cross-module graph", () => {
  it("knows which module owns each entity", () => {
    expect(graph.entityOwner.get("claim")?.module.name).toBe("Claims_CS");
  });

  it("links a caller in one module to a producer in another", () => {
    const edges = graph.outgoing.get("claims_ui.ondeleteclaim") ?? [];
    expect(edges.map((edge) => `${edge.to.module}.${edge.to.element}`)).toContain(
      "Claims_CS.DeleteClaim",
    );
  });

  it("finds the reference cycle the demo portfolio contains", () => {
    expect(graph.cycles.length).toBeGreaterThan(0);
    expect(graph.cycles.flat()).toContain("Claims_CS");
  });

  it("orders the layers so an upward reference is a comparison", () => {
    expect(layerRank("EndUser")).toBeGreaterThan(layerRank("Core"));
    expect(layerRank("Core")).toBeGreaterThan(layerRank("Foundation"));
    expect(layerRank("Unknown")).toBe(0);
  });

  it("reports a cycle only when one exists", () => {
    const acyclic = new Map([
      ["a", new Set(["b"])],
      ["b", new Set(["c"])],
      ["c", new Set<string>()],
    ]);
    expect(findCycles(acyclic)).toEqual([]);
    const cyclic = new Map([
      ["a", new Set(["b"])],
      ["b", new Set(["a"])],
    ]);
    expect(findCycles(cyclic).length).toBe(1);
  });
});

describe("tracing backwards to an entry point", () => {
  const target = { module: "Claims_CS", element: "DeleteClaim", kind: "Action" as const };

  it("walks from a core action out to the screen that reaches it", () => {
    const paths = entryPaths(graph, target);
    expect(paths.length).toBeGreaterThan(0);
    const hops = paths[0].hops.map((hop) => `${hop.module}.${hop.element}`);
    expect(hops[0]).toBe("Claims_UI.ClaimList");
    expect(hops.at(-1)).toBe("Claims_CS.DeleteClaim");
  });

  it("names the screens that can reach it, which is what role checks hang off", () => {
    const screens = reachingScreens(graph, target);
    expect(screens.map((entry) => entry.screen.name)).toContain("ClaimList");
    expect(screens.some((entry) => entry.screen.anonymous)).toBe(true);
  });
});

import { hubDb, jsonError, portfolioOrThrow } from "@/lib/trace-hub/server";
import { buildGraph, layerRank, referenceIsWrongWay } from "@/lib/trace-hub/graph";
import { listFindings } from "@/lib/trace-hub/db/queries";
import type { Severity } from "@/lib/trace-hub/types";

const WEIGHT: Record<Severity, number> = { Critical: 4, High: 3, Medium: 2, Low: 1 };

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const db = hubDb();
    const portfolio = portfolioOrThrow(db, params.get("portfolio") ?? undefined);
    const graph = buildGraph(portfolio);
    const findings = listFindings(db, { portfolioId: portfolio.id, limit: 5000 });

    const riskByModule = new Map<string, { score: number; count: number }>();
    for (const finding of findings) {
      const entry = riskByModule.get(finding.module) ?? { score: 0, count: 0 };
      entry.score += WEIGHT[finding.severity];
      entry.count += 1;
      riskByModule.set(finding.module, entry);
    }

    const nodes = graph.modules.map((mod) => {
      const risk = riskByModule.get(mod.name) ?? { score: 0, count: 0 };
      const elements =
        mod.screens.length +
        mod.actions.length +
        mod.entities.length +
        mod.structures.length +
        mod.restEndpoints.length;
      return {
        name: mod.name,
        platform: mod.platform,
        layer: mod.layer,
        kind: mod.kind,
        rank: layerRank(mod.layer),
        elements,
        nodeCount: mod.actions.reduce((total, action) => total + action.nodes.length, 0),
        consumers: [...(graph.moduleConsumers.get(mod.name) ?? [])],
        riskScore: risk.score,
        findings: risk.count,
        gaps: mod.extractionGaps.length,
      };
    });

    const inCycle = new Set(graph.cycles.flat());
    const edges = graph.modules.flatMap((mod) =>
      mod.dependencies.map((dep) => {
        const producer = graph.moduleByName.get(dep.module.toLowerCase());
        return {
          from: mod.name,
          to: dep.module,
          kind: dep.kind ?? "Mixed",
          elements: dep.elements ?? [],
          /** An edge whose both ends sit on a known cycle. */
          cyclic: inCycle.has(mod.name) && inCycle.has(dep.module),
          /**
           * Wrong for the platform's own model: up the Canvas on O11, or
           * between two apps (or library to app) on ODC.
           */
          wrongWay: producer ? referenceIsWrongWay(mod, producer) : false,
          unresolved: !producer,
        };
      }),
    );

    return Response.json({
      portfolio: { id: portfolio.id, name: portfolio.name, platform: portfolio.environment?.platform },
      nodes,
      edges,
      cycles: graph.cycles,
      calls: [...graph.outgoing.values()].flat().map((edge) => ({
        fromModule: edge.from.module,
        fromElement: edge.from.element,
        toModule: edge.to.module,
        toElement: edge.to.element,
        line: edge.line,
        unresolved: edge.unresolved ?? false,
      })),
    });
  } catch (error) {
    return jsonError(error, 404);
  }
}

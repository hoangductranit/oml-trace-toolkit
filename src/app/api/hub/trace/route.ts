import { hubDb, jsonError, portfolioOrThrow } from "@/lib/trace-hub/server";
import { buildGraph, entryPaths, refKey, type ElementRef } from "@/lib/trace-hub/graph";
import { listFindings } from "@/lib/trace-hub/db/queries";
import type { Severity } from "@/lib/trace-hub/types";

const WEIGHT: Record<Severity, number> = { Critical: 4, High: 3, Medium: 2, Low: 1 };

/** `Module.Element`, the way the CLI and the UI both name an element. */
function parseTarget(raw: string): { module: string; element: string } {
  const dot = raw.lastIndexOf(".");
  if (dot < 1) throw new Error(`Name the target as Module.Element, not "${raw}".`);
  return { module: raw.slice(0, dot), element: raw.slice(dot + 1) };
}

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const raw = params.get("target");
    if (!raw) throw new Error("Pass a target as Module.Element.");

    const db = hubDb();
    const portfolio = portfolioOrThrow(db, params.get("portfolio") ?? undefined);
    const graph = buildGraph(portfolio);
    const { module, element } = parseTarget(raw);

    const match = [...graph.elements.values()].find(
      (candidate) =>
        candidate.ref.module.toLowerCase() === module.toLowerCase() &&
        candidate.ref.element.toLowerCase() === element.toLowerCase(),
    );
    if (!match) throw new Error(`The cache holds no element called ${raw}.`);

    const ref: ElementRef = match.ref;
    const key = refKey(ref);
    const findings = listFindings(db, { portfolioId: portfolio.id, limit: 5000 });
    const own = findings.filter((f) => f.module === ref.module && f.element === ref.element);

    const paths = entryPaths(graph, ref, Number(params.get("limit") ?? 8)).map((path) => ({
      entry: path.entry,
      hops: path.hops.map((hop) => {
        const hopFindings = findings.filter(
          (f) => f.module === hop.module && f.element === hop.element,
        );
        return {
          ...hop,
          layer: graph.moduleByName.get(hop.module)?.layer ?? "Unknown",
          platform: graph.moduleByName.get(hop.module)?.platform,
          findings: hopFindings.length,
          /** Drives the waterfall bars: risk, not time, is what a static read knows. */
          riskScore: hopFindings.reduce((total, f) => total + WEIGHT[f.severity], 0),
          worst: hopFindings[0]?.severity,
        };
      }),
    }));

    return Response.json({
      target: ref,
      layer: match.module.layer,
      platform: match.module.platform,
      nodes: match.action?.nodes ?? [],
      widgets: match.screen?.widgets ?? [],
      roles: match.screen?.roles ?? [],
      isPublic: match.action?.isPublic ?? false,
      description: match.action?.description ?? match.screen?.description,
      callers: (graph.incoming.get(key) ?? []).map((edge) => edge.from),
      callees: (graph.outgoing.get(key) ?? []).map((edge) => ({ ...edge.to, line: edge.line })),
      paths,
      findings: own,
      aiTokensUsed: 0,
    });
  } catch (error) {
    return jsonError(error, 404);
  }
}

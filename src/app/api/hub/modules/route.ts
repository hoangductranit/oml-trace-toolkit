import { hubDb, jsonError, portfolioOrThrow } from "@/lib/trace-hub/server";
import type { OmlModule } from "@/lib/trace-hub/types";

function summarise(mod: OmlModule) {
  return {
    name: mod.name,
    platform: mod.platform,
    layer: mod.layer,
    kind: mod.kind,
    sourceKind: mod.sourceKind,
    revision: mod.revision,
    app: mod.app,
    counts: {
      screens: mod.screens.length,
      actions: mod.actions.length,
      entities: mod.entities.length,
      structures: mod.structures.length,
      nodes: mod.actions.reduce((total, action) => total + action.nodes.length, 0),
      rest: mod.restEndpoints.length,
      code: mod.codeFragments.length,
      roles: mod.roles.length,
      gaps: mod.extractionGaps.length,
    },
    dependencies: mod.dependencies,
  };
}

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const portfolio = portfolioOrThrow(hubDb(), params.get("portfolio") ?? undefined);
    const name = params.get("name");

    if (name) {
      const mod = portfolio.modules.find((m) => m.name.toLowerCase() === name.toLowerCase());
      if (!mod) throw new Error(`The cache holds no module named ${name}.`);
      return Response.json({ module: mod });
    }
    return Response.json({
      portfolio: { id: portfolio.id, name: portfolio.name },
      modules: portfolio.modules.map(summarise),
    });
  } catch (error) {
    return jsonError(error, 404);
  }
}

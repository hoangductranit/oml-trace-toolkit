import { assertSameOrigin, hubDb, jsonError, portfolioOrThrow } from "@/lib/trace-hub/server";
import { removeModules, writeFindings } from "@/lib/trace-hub/db/indexer";
import { loadPortfolio } from "@/lib/trace-hub/db/queries";
import { analyzePortfolio } from "@/lib/trace-hub/analyzer";
import type { OmlModule } from "@/lib/trace-hub/types";

/** File imports, as opposed to a module a connector or the demo seed brought in. */
const IMPORTED_SOURCES = ["oml-binary", "package-zip", "outdoc-xml", "snapshot-json"];

function summarise(mod: OmlModule) {
  return {
    name: mod.name,
    platform: mod.platform,
    layer: mod.layer,
    kind: mod.kind,
    sourceKind: mod.sourceKind,
    sourcePath: mod.sourcePath,
    sizeBytes: mod.sizeBytes,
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
      portfolio: {
        id: portfolio.id,
        name: portfolio.name,
        stage: portfolio.environment?.stage,
      },
      modules: portfolio.modules.map(summarise),
      importedSources: IMPORTED_SOURCES,
    });
  } catch (error) {
    return jsonError(error, 404);
  }
}

/**
 * Takes modules out of the cache again.
 *
 * `name` removes those modules, repeated for several; `imported=1` removes every
 * module that came from a dropped file, which is the one-click way to undo an
 * import. The audit is re-run afterwards so a cross-module finding cannot keep
 * citing a module that is no longer there.
 */
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const params = new URL(request.url).searchParams;
    const db = hubDb();
    const portfolio = portfolioOrThrow(db, params.get("portfolio") ?? undefined);

    const named = params.getAll("name").filter((name) => name.trim().length > 0);
    const wantsImported = params.get("imported") === "1";
    const targets = wantsImported
      ? portfolio.modules
          .filter((mod) => IMPORTED_SOURCES.includes(mod.sourceKind))
          .map((mod) => mod.name)
      : named;

    if (targets.length === 0) {
      throw new Error(
        wantsImported
          ? "There is no imported module to remove: everything in this portfolio came from a connector or the demo seed."
          : "Name at least one module to remove.",
      );
    }

    const result = removeModules(db, portfolio.id, targets);

    let findings = 0;
    if (!result.portfolioRemoved) {
      const remaining = loadPortfolio(db, portfolio.id);
      if (remaining) {
        const analysis = analyzePortfolio(remaining);
        writeFindings(db, portfolio.id, analysis.findings);
        findings = analysis.findings.length;
      }
    }

    return Response.json({
      ...result,
      portfolio: {
        id: portfolio.id,
        name: portfolio.name,
        stage: portfolio.environment?.stage,
      },
      findings,
      aiTokensUsed: 0,
    });
  } catch (error) {
    return jsonError(error);
  }
}

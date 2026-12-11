import { assertSameOrigin, hubDb, jsonError, seedDemo } from "@/lib/trace-hub/server";
import { clearCache } from "@/lib/trace-hub/db/indexer";
import { analyzePortfolio } from "@/lib/trace-hub/analyzer";

/**
 * Empties the cache, every portfolio of it.
 *
 * Removing imported modules one by one leaves anything else that was cached, so
 * the other tabs keep answering from it. This is the one action that leaves the
 * hub with nothing: no modules, no findings, no flows, no entities, no search
 * index, and no demo portfolio quietly seeded back on the next request.
 */
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const cleared = clearCache(hubDb());
    return Response.json({ cleared, aiTokensUsed: 0 });
  } catch (error) {
    return jsonError(error);
  }
}

/** Puts the sample portfolio back, for a look around an empty hub. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const db = hubDb();
    const portfolio = seedDemo(db);
    return Response.json({
      portfolio: { id: portfolio.id, name: portfolio.name },
      modules: portfolio.modules.length,
      findings: analyzePortfolio(portfolio).findings.length,
      aiTokensUsed: 0,
    });
  } catch (error) {
    return jsonError(error);
  }
}

import { assertSameOrigin, hubDb, jsonError, portfolioOrThrow } from "@/lib/trace-hub/server";
import { writeFindings } from "@/lib/trace-hub/db/indexer";
import { analyzePortfolio } from "@/lib/trace-hub/analyzer";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = (await request.json().catch(() => ({}))) as { portfolio?: string };
    const db = hubDb();
    const portfolio = portfolioOrThrow(db, body.portfolio);

    const started = Date.now();
    const analysis = analyzePortfolio(portfolio);
    writeFindings(db, portfolio.id, analysis.findings);

    return Response.json({
      ...analysis,
      durationMs: Date.now() - started,
      modules: portfolio.modules.length,
    });
  } catch (error) {
    return jsonError(error);
  }
}

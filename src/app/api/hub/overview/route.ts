import { hubDb, jsonError } from "@/lib/trace-hub/server";
import { hubOverview, listExtractionGaps, listPortfolios, listSyncState } from "@/lib/trace-hub/db/queries";

export async function GET(request: Request) {
  try {
    const portfolioId = new URL(request.url).searchParams.get("portfolio") ?? undefined;
    const db = hubDb();
    const overview = hubOverview(db, portfolioId);
    if (!overview) {
      return Response.json({ empty: true, portfolios: [] });
    }
    return Response.json({
      ...overview,
      portfolios: listPortfolios(db),
      gaps: listExtractionGaps(db, portfolioId),
      sources: listSyncState(db, portfolioId),
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}

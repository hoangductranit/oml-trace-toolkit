import { hubDb, jsonError } from "@/lib/trace-hub/server";
import { search } from "@/lib/trace-hub/db/queries";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const query = params.get("q") ?? "";
    if (query.trim().length < 2) return Response.json({ hits: [] });

    const hits = search(hubDb(), query, {
      portfolioId: params.get("portfolio") ?? undefined,
      limit: Number(params.get("limit") ?? 40),
      modules: params.get("module")?.split(",").filter(Boolean),
    });
    return Response.json({ hits, aiTokensUsed: 0 });
  } catch (error) {
    return jsonError(error, 500);
  }
}

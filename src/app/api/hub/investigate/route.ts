import { assertSameOrigin, hubDb, jsonError, portfolioOrThrow } from "@/lib/trace-hub/server";
import { listFindings, search } from "@/lib/trace-hub/db/queries";
import { investigate } from "@/lib/trace-hub/investigator";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = (await request.json()) as {
      issue?: string;
      portfolio?: string;
      modules?: string[];
      limit?: number;
    };
    const issue = (body.issue ?? "").trim();
    if (!issue) throw new Error("Describe the issue first.");

    const db = hubDb();
    const portfolio = portfolioOrThrow(db, body.portfolio);
    const stored = listFindings(db, { portfolioId: portfolio.id, limit: 5000 });
    const hits = search(db, issue, { portfolioId: portfolio.id, limit: 25 }).map((hit) => ({
      module: hit.module,
      element: hit.element,
      node: hit.node,
      line: hit.line,
      score: -hit.score,
      snippet: hit.excerpt,
    }));

    const result = investigate(portfolio, {
      issue,
      findings: stored.length > 0 ? stored : undefined,
      searchHits: hits,
      scopeModules: body.modules,
      limit: body.limit ?? 8,
    });
    return Response.json(result);
  } catch (error) {
    return jsonError(error);
  }
}

import { hubDb, jsonError } from "@/lib/trace-hub/server";
import { listFindings } from "@/lib/trace-hub/db/queries";
import type { FindingCategory, Severity } from "@/lib/trace-hub/types";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const list = (name: string) => params.get(name)?.split(",").filter(Boolean);
    const rule = params.get("rule");
    let findings = listFindings(hubDb(), {
      portfolioId: params.get("portfolio") ?? undefined,
      categories: list("category") as FindingCategory[] | undefined,
      severities: list("severity") as Severity[] | undefined,
      modules: list("module"),
      limit: Number(params.get("limit") ?? 1000),
    });
    if (rule) findings = findings.filter((finding) => finding.ruleId === rule);
    return Response.json({ findings, aiTokensUsed: 0 });
  } catch (error) {
    return jsonError(error, 500);
  }
}

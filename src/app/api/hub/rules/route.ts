import { jsonError } from "@/lib/trace-hub/server";
import { RULE_CATALOG, rulesByCategory } from "@/lib/trace-hub/analyzer";

export async function GET(request: Request) {
  try {
    const category = new URL(request.url).searchParams.get("category");
    const rules = category
      ? RULE_CATALOG.filter((rule) => rule.category === category)
      : RULE_CATALOG;
    return Response.json({ total: RULE_CATALOG.length, rules, byCategory: rulesByCategory() });
  } catch (error) {
    return jsonError(error, 500);
  }
}

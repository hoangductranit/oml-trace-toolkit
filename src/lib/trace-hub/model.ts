import type { CodeFragment, OmlModule, Portfolio } from "./types";

/**
 * SQL and JavaScript live in two places in an OutSystems module: as a file the
 * module owns (a theme's CSS, a required script) and as the body of a flow node.
 * Everything downstream wants one list, so this mirrors node payloads into the
 * module's code fragments, keyed by node so a re-run cannot duplicate them.
 */
export function withDerivedCodeFragments(mod: OmlModule): OmlModule {
  const have = new Set(
    mod.codeFragments.filter((f) => f.nodeId).map((f) => `${f.nodeId}:${f.lang}`),
  );
  const derived: CodeFragment[] = [];

  for (const action of mod.actions) {
    for (const node of action.nodes) {
      if (node.kind === "SQL" && node.sql?.query && !have.has(`${node.id}:sql`)) {
        derived.push({
          name: `${action.name} / ${node.sql.name}`,
          lang: "sql",
          owner: action.name,
          ownerKind: "Action",
          elementName: action.name,
          nodeId: node.id,
          code: node.sql.query,
          extracted: true,
        });
      }
      if (node.kind === "JavaScript" && !have.has(`${node.id}:javascript`)) {
        derived.push({
          name: `${action.name} / ${node.script?.name ?? node.label}`,
          lang: "javascript",
          owner: action.name,
          ownerKind: "Action",
          elementName: action.name,
          nodeId: node.id,
          code: node.script?.code,
          extracted: Boolean(node.script?.code),
          reason: node.script?.code
            ? undefined
            : (node.script?.reason ??
              "the JavaScript node is in the model but its code could not be read"),
        });
      }
    }
  }

  if (derived.length === 0) return mod;
  return { ...mod, codeFragments: [...mod.codeFragments, ...derived] };
}

export function normalizePortfolio(portfolio: Portfolio): Portfolio {
  return { ...portfolio, modules: portfolio.modules.map(withDerivedCodeFragments) };
}

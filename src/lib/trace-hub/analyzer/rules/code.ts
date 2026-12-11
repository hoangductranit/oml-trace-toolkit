import type { Finding, OmlModule } from "../../types";
import type { TraceGraph } from "../../graph";
import { lineOfOffset, makeFinding, snippetAt } from "../finding";
import { patternRulesFor } from "./patterns";

/**
 * Runs the text rules over every SQL statement, stylesheet and script the hub
 * holds, then adds the checks that need the surrounding model rather than the
 * text: an Expand Inline parameter, a query with no row cap, an inline style on a
 * widget, and a fetch with no failure path.
 */
export function codeRules(graph: TraceGraph): Finding[] {
  const findings: Finding[] = [];

  for (const mod of graph.modules) {
    for (const fragment of mod.codeFragments) {
      if (!fragment.code) continue;
      const rules = patternRulesFor(fragment.lang, mod.platform);

      for (const rule of rules) {
        const re = new RegExp(rule.pattern.source, rule.pattern.flags);
        const cap = rule.maxPerFragment ?? 2;
        let hits = 0;
        let match: RegExpExecArray | null;

        while (hits < cap && (match = re.exec(fragment.code))) {
          hits++;
          findings.push(
            makeFinding({
              ruleId: rule.id,
              category: rule.category,
              severity: rule.severity,
              title: rule.title,
              detail: rule.detail,
              remediation: rule.remediation,
              module: mod.name,
              element: fragment.elementName ?? fragment.owner,
              node: fragment.nodeId,
              line: lineOfOffset(fragment.code, match.index),
              snippet: snippetAt(fragment.code, match.index),
              evidence: [`${fragment.lang} in ${fragment.name}`],
            }),
          );
          if (match.index === re.lastIndex) re.lastIndex++;
        }
      }

      findings.push(...javascriptContextRules(mod, fragment.name, fragment.code, fragment.elementName, fragment.nodeId));
    }

    findings.push(...sqlModelRules(mod));
    findings.push(...inlineStyleRules(mod));
  }

  return findings;
}

/** Checks that need the shape of the script, not a single line. */
function javascriptContextRules(
  mod: OmlModule,
  fragmentName: string,
  code: string,
  element?: string,
  nodeId?: string,
): Finding[] {
  const findings: Finding[] = [];
  const isJs = /\.(?:js|mjs)$/i.test(fragmentName) || /fetch\s*\(|\$parameters/.test(code);
  if (!isJs) return findings;

  const callsNetwork = /\bfetch\s*\(|XMLHttpRequest|\$\.ajax\s*\(/.test(code);
  const handlesFailure = /\.catch\s*\(|try\s*\{|onerror|catch\s*\(/.test(code);
  if (callsNetwork && !handlesFailure) {
    const offset = code.search(/\bfetch\s*\(|XMLHttpRequest|\$\.ajax\s*\(/);
    findings.push(
      makeFinding({
        ruleId: "JS008",
        category: "JavaScript",
        severity: "High",
        title: "Network call with no failure path",
        detail:
          "The script calls out to the network and never handles a rejection, so a timeout or a 500 leaves the screen in its loading state with nothing shown to the user.",
        remediation:
          "Add a .catch (or try/catch with await) that surfaces the failure, and reset whatever loading flag the screen set.",
        module: mod.name,
        element: element ?? fragmentName,
        node: nodeId,
        line: offset >= 0 ? lineOfOffset(code, offset) : undefined,
        snippet: offset >= 0 ? snippetAt(code, offset) : undefined,
        evidence: [`javascript in ${fragmentName}`],
      }),
    );
  }

  if (/setInterval\s*\(/.test(code) && !/clearInterval\s*\(/.test(code)) {
    // JS007 already reports the interval itself; this records the missing teardown.
    const offset = code.search(/setInterval\s*\(/);
    findings.push(
      makeFinding({
        ruleId: "JS009",
        category: "JavaScript",
        severity: "Medium",
        title: "Interval is never cleared",
        detail:
          "Nothing in this script calls clearInterval, so the polling keeps running after the user leaves the screen.",
        remediation: "Keep the handle and clear it in the screen's OnDestroy event.",
        module: mod.name,
        element: element ?? fragmentName,
        node: nodeId,
        line: offset >= 0 ? lineOfOffset(code, offset) : undefined,
        snippet: offset >= 0 ? snippetAt(code, offset) : undefined,
      }),
    );
  }

  return findings;
}

/** SQL checks that read the node's configuration rather than its text. */
function sqlModelRules(mod: OmlModule): Finding[] {
  const findings: Finding[] = [];

  for (const action of mod.actions) {
    for (const node of action.nodes) {
      const sql = node.sql;
      if (!sql) continue;

      for (const param of sql.expandInline ?? []) {
        findings.push(
          makeFinding({
            ruleId: "SQL001",
            category: "SQL",
            severity: "Critical",
            title: `Expand Inline parameter @${param} is injectable`,
            detail:
              `@${param} is marked Expand Inline, so its value is pasted into the statement before the database parses it. ` +
              "Any caller that controls the value controls the SQL.",
            remediation:
              "Turn Expand Inline off and bind the value normally. When the shape of the query really must vary, build it from a fixed set of alternatives in the flow rather than from a parameter.",
            module: mod.name,
            element: action.name,
            node: node.id,
            line: node.line,
            snippet: sql.query.split("\n")[0],
            evidence: [`SQL node ${sql.name}`, `Expand Inline: ${(sql.expandInline ?? []).join(", ")}`],
          }),
        );
      }

      const isSelect = /^\s*(?:with|select)/i.test(sql.query);
      if (isSelect && sql.maxRecords === undefined) {
        findings.push(
          makeFinding({
            ruleId: "SQL007",
            category: "SQL",
            severity: "Medium",
            title: "Query has no Max. Records",
            detail:
              "The SQL node returns every matching row. As the table grows, the same screen gets slower and eventually times out.",
            remediation:
              "Set Max. Records, or page the query with a start index and a count the caller passes in.",
            module: mod.name,
            element: action.name,
            node: node.id,
            line: node.line,
            snippet: sql.query.split("\n")[0],
          }),
        );
      }
    }
  }

  return findings;
}

function inlineStyleRules(mod: OmlModule): Finding[] {
  const findings: Finding[] = [];
  for (const screen of mod.screens) {
    for (const widget of screen.widgets) {
      if (!widget.inlineStyle) continue;
      findings.push(
        makeFinding({
          ruleId: "CSS007",
          category: "CSS",
          severity: "Medium",
          title: `Inline style on ${widget.name}`,
          detail:
            "The style lives on the widget, so it is invisible to the theme, cannot be reused, and overrides every stylesheet rule.",
          remediation:
            "Move the declarations into the theme or the screen's stylesheet and give the widget a style class.",
          module: mod.name,
          element: screen.name,
          node: widget.name,
          snippet: widget.inlineStyle,
          evidence: [`${screen.kind} ${screen.name}`],
        }),
      );
    }
  }
  return findings;
}

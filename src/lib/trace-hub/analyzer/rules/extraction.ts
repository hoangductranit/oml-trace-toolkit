import type { Finding } from "../../types";
import { refKey, type TraceGraph } from "../../graph";
import { makeFinding } from "../finding";

/**
 * Extraction rules: the honesty layer.
 *
 * An audit is only worth as much as the model it read. Where the hub could not
 * read something — an encrypted `.oml`, a minified bundle, a module nothing has
 * synced yet — it says so as a finding, with the remedy, instead of quietly
 * reporting a clean result.
 */
export function extractionRules(graph: TraceGraph): Finding[] {
  const findings: Finding[] = [];

  for (const mod of graph.modules) {
    /* EXT001: a gap the parser or connector recorded */
    for (const gap of mod.extractionGaps) {
      findings.push(
        makeFinding({
          ruleId: "EXT001",
          category: "Extraction",
          severity: "Medium",
          title: `${mod.name}: ${gap.area} could not be read`,
          detail: `${gap.reason}. Findings about this part of ${mod.name} are therefore incomplete, not absent.`,
          remediation: gap.remedy,
          module: mod.name,
          evidence: [`source: ${mod.sourceKind}`],
        }),
      );
    }

    /* EXT002: a fragment the hub knows about but could not read */
    for (const fragment of mod.codeFragments) {
      if (fragment.extracted) continue;
      findings.push(
        makeFinding({
          ruleId: "EXT002",
          category: "Extraction",
          severity: "Low",
          title: `${fragment.lang} in ${fragment.name} was not readable`,
          detail:
            fragment.reason ??
            "The fragment is referenced by the model but its source could not be read, so none of the code rules ran against it.",
          remediation:
            "Re-sync the module from Service Studio (O11) or import the generated-source package, which carries the readable version of this file.",
          module: mod.name,
          element: fragment.elementName ?? fragment.owner,
          node: fragment.nodeId,
        }),
      );
    }

    /* EXT003: a module read from a binary export only */
    if (mod.sourceKind === "oml-binary" && mod.actions.every((a) => a.nodes.length === 0)) {
      findings.push(
        makeFinding({
          ruleId: "EXT003",
          category: "Extraction",
          severity: "High",
          title: `${mod.name} was read from an .oml with no readable flows`,
          detail:
            "The `.oml` container is compressed and partly encrypted, and OutSystems does not publish its layout, so a file on its own cannot give node-level logic. The module's shape is known; what happens inside its actions is not.",
          remediation:
            "Open the module in Service Studio and sync it through the Service Studio MCP server, or import the LifeTime generated-source package, to get the flows.",
          module: mod.name,
        }),
      );
    }
  }

  /* EXT004: a producer module nothing has synced */
  const missing = new Map<string, Set<string>>();
  for (const mod of graph.modules) {
    for (const dep of mod.dependencies) {
      if (graph.moduleByName.has(dep.module.toLowerCase())) continue;
      const consumers = missing.get(dep.module) ?? new Set<string>();
      consumers.add(mod.name);
      missing.set(dep.module, consumers);
    }
  }
  for (const [producer, consumers] of missing) {
    findings.push(
      makeFinding({
        ruleId: "EXT004",
        category: "Extraction",
        severity: "Medium",
        title: `${producer} is referenced but not in this cache`,
        detail:
          `${[...consumers].join(", ")} consume ${producer}, and the hub has never seen it. Any trace through it stops at the boundary, ` +
          "and an audit of this portfolio cannot tell you what happens on the other side.",
        remediation: `Sync ${producer} as well (it may live in another application or another environment), then re-run the audit.`,
        module: [...consumers][0],
        evidence: [...consumers],
      }),
    );
  }

  /* EXT005: a call whose target is not in the model */
  for (const mod of graph.modules) {
    for (const action of mod.actions) {
      for (const node of action.nodes) {
        if (!node.call) continue;
        const target = {
          module: node.call.module ?? mod.name,
          element: node.call.action,
          kind: "Action" as const,
        };
        if (graph.elements.has(refKey(target))) continue;
        if (!graph.moduleByName.has(target.module.toLowerCase())) continue; // EXT004 covers this

        findings.push(
          makeFinding({
            ruleId: "EXT005",
            category: "Extraction",
            severity: "Low",
            title: `${node.label} calls ${target.module}.${target.element}, which is not in the model`,
            detail:
              "The call is in the flow but the target action was not found in the module the hub holds, so either that module is a stale revision or the action is private and was not indexed.",
            remediation: `Re-sync ${target.module} and re-run the audit; if the action is private, the trace simply stops here.`,
            module: mod.name,
            element: action.name,
            node: node.id,
            line: node.line,
          }),
        );
      }
    }
  }

  return findings;
}

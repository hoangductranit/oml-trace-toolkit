import type { ActionEl, Finding, FlowNode, OmlModule } from "../../types";
import type { TraceGraph } from "../../graph";
import { makeFinding } from "../finding";

/**
 * Logic rules: what the flow inside an action does.
 *
 * The expensive mistakes here are a query inside a loop, a query with no row cap,
 * and a flow that has no path for the failure case. All three are visible in the
 * node graph without running anything.
 */
const BIG_FLOW_NODES = 25;
const MANY_BRANCHES = 8;
const MANY_INPUTS = 7;
const WIDE_AGGREGATE_SOURCES = 5;

function loopAncestors(action: ActionEl): Map<string, FlowNode> {
  const byId = new Map(action.nodes.map((n) => [n.id, n]));
  const loops = new Map<string, FlowNode>();

  for (const node of action.nodes) {
    let parentId = node.parentId;
    let guard = 0;
    while (parentId && guard++ < 10) {
      const parent = byId.get(parentId);
      if (!parent) break;
      if (parent.kind === "ForEach") {
        loops.set(node.id, parent);
        break;
      }
      parentId = parent.parentId;
    }
  }

  // A node that a ForEach points back to is also inside the loop.
  for (const loop of action.nodes.filter((n) => n.kind === "ForEach")) {
    for (const node of action.nodes) {
      if (node.targets.includes(loop.id) && node.id !== loop.id && !loops.has(node.id)) {
        loops.set(node.id, loop);
      }
    }
  }
  return loops;
}

function fetchesData(node: FlowNode): boolean {
  return node.kind === "Aggregate" || node.kind === "SQL" || node.kind === "RestCall";
}

function writesData(node: FlowNode): boolean {
  return (node.entityOps ?? []).some((op) => op.op !== "Read");
}

export function logicRules(graph: TraceGraph): Finding[] {
  const findings: Finding[] = [];

  for (const mod of graph.modules) {
    for (const action of mod.actions) {
      const loops = loopAncestors(action);
      const nodes = action.nodes;

      /* LOG001: a query inside a loop */
      for (const node of nodes) {
        const loop = loops.get(node.id);
        if (!loop || !fetchesData(node)) continue;
        findings.push(
          makeFinding({
            ruleId: "LOG001",
            category: "Logic",
            severity: "High",
            title: `${node.label} runs inside the loop ${loop.label}`,
            detail:
              "The query is executed once per iteration, so the number of round trips grows with the data. This is the single most common cause of a screen that is fine in test and slow in production.",
            remediation:
              "Fetch the rows once before the loop and join or group there, or replace the loop with one aggregate or SQL that returns the whole result set.",
            module: mod.name,
            element: action.name,
            node: node.id,
            line: node.line,
            evidence: [`loop: ${loop.label}`, `query: ${node.label}`],
          }),
        );
      }

      /* LOG002: a query with no row cap */
      for (const node of nodes) {
        if (node.kind !== "Aggregate" || !node.aggregate) continue;
        const agg = node.aggregate;
        if (agg.maxRecords !== undefined) continue;
        const unfiltered = (agg.filters ?? []).length === 0;
        findings.push(
          makeFinding({
            ruleId: "LOG002",
            category: "Logic",
            severity: unfiltered ? "High" : "Medium",
            title: `${agg.name} has no Max. Records${unfiltered ? " and no filter" : ""}`,
            detail: unfiltered
              ? "The aggregate reads the whole table into memory every time this action runs."
              : "The aggregate returns every matching row, so the cost grows with the data.",
            remediation:
              "Set Max. Records and page the result, and add a filter that narrows the set to what the caller needs.",
            module: mod.name,
            element: action.name,
            node: node.id,
            line: node.line,
            evidence: [`sources: ${agg.sources.join(", ")}`],
          }),
        );
      }

      /* LOG015: an aggregate joining many sources */
      for (const node of nodes) {
        const sources = node.aggregate?.sources.length ?? 0;
        if (sources < WIDE_AGGREGATE_SOURCES) continue;
        findings.push(
          makeFinding({
            ruleId: "LOG015",
            category: "Logic",
            severity: "Medium",
            title: `${node.label} joins ${sources} sources`,
            detail:
              "An aggregate over this many entities is hard for the database to plan, and one missing join condition multiplies the rows.",
            remediation:
              "Split the fetch, or move it to a SQL node where the joins and the indexes are explicit.",
            module: mod.name,
            element: action.name,
            node: node.id,
            line: node.line,
            evidence: node.aggregate?.sources,
          }),
        );
      }

      /* LOG003: no failure path around a call that can fail */
      const risky = nodes.find((n) => n.kind === "RestCall" || (n.kind === "SQL" && writesData(n)));
      const handled =
        nodes.some((n) => n.kind === "ExceptionHandler") || mod.hasGlobalExceptionHandler === true;
      if (risky && !handled) {
        findings.push(
          makeFinding({
            ruleId: "LOG003",
            category: "Logic",
            severity: "High",
            title: `${action.name} has no exception handler`,
            detail:
              `${risky.label} can fail for reasons outside this module (a timeout, a constraint, an outage), and nothing in the flow catches it. ` +
              "The user gets the platform's error screen and any partial write stays behind.",
            remediation:
              "Add an exception handler flow that logs the failure and returns a message the screen can show, and make sure the writes before it are rolled back or re-tried.",
            module: mod.name,
            element: action.name,
            node: risky.id,
            line: risky.line,
          }),
        );
      }

      /* LOG005: a timer that writes without committing */
      if (action.kind === "Timer") {
        const writes = nodes.filter(writesData);
        if (writes.length > 0 && !nodes.some((n) => n.kind === "CommitTransaction")) {
          findings.push(
            makeFinding({
              ruleId: "LOG005",
              category: "Logic",
              severity: "High",
              title: `Timer ${action.name} writes without committing`,
              detail:
                "The whole timer runs in one transaction, so a failure near the end discards every row it had already processed, and a long run holds locks for its entire duration.",
              remediation:
                "Commit in batches (CommitTransaction after each chunk) and keep a cursor so a re-run resumes instead of starting over.",
              module: mod.name,
              element: action.name,
              node: writes[0].id,
              line: writes[0].line,
            }),
          );
        }
        if (!action.timeoutMinutes) {
          findings.push(
            makeFinding({
              ruleId: "LOG016",
              category: "Logic",
              severity: "Medium",
              title: `Timer ${action.name} has no timeout`,
              detail:
                "Without a timeout the job can run until the platform kills it, and the next scheduled run can start on top of it.",
              remediation: "Set a timeout that matches the batch size, and make the job restartable.",
              module: mod.name,
              element: action.name,
            }),
          );
        }
      }

      /* LOG006 / LOG007: size and branching */
      if (nodes.length > BIG_FLOW_NODES) {
        findings.push(
          makeFinding({
            ruleId: "LOG006",
            category: "Logic",
            severity: "Low",
            title: `${action.name} has ${nodes.length} nodes`,
            detail: "A flow this long is hard to read and almost impossible to cover with tests.",
            remediation: "Extract the steps into named actions that each do one thing.",
            module: mod.name,
            element: action.name,
          }),
        );
      }
      const branches = nodes.filter((n) => n.kind === "If" || n.kind === "Switch").length;
      if (branches > MANY_BRANCHES) {
        findings.push(
          makeFinding({
            ruleId: "LOG007",
            category: "Logic",
            severity: "Low",
            title: `${action.name} has ${branches} decisions`,
            detail:
              "This many branches means many paths through one action, and the ones that matter rarely all get tested.",
            remediation:
              "Move the decision table into data (a static entity or a rules entity) or split the action per case.",
            module: mod.name,
            element: action.name,
          }),
        );
      }

      /* LOG008 / LOG009 / LOG010: flow integrity */
      const byId = new Map(nodes.map((n) => [n.id, n]));
      for (const node of nodes) {
        if (node.targets.length === 0 && !["End", "RaiseError", "Destination"].includes(node.kind)) {
          findings.push(
            makeFinding({
              ruleId: "LOG008",
              category: "Logic",
              severity: "Medium",
              title: `${node.label} is a dead end`,
              detail:
                "The node has no outgoing connector and is not an End, so this path of the flow stops without finishing.",
              remediation: "Connect it to the next step or to End.",
              module: mod.name,
              element: action.name,
              node: node.id,
              line: node.line,
            }),
          );
        }
      }

      const start = nodes.find((n) => n.kind === "Start");
      if (nodes.length === 0) {
        findings.push(
          makeFinding({
            ruleId: "LOG014",
            category: "Logic",
            severity: "Low",
            title: `${action.name} has no logic`,
            detail:
              "The action exists but its flow is empty, which is either an unfinished change or a leftover stub callers still reference.",
            remediation: "Implement it, or delete it and remove the references.",
            module: mod.name,
            element: action.name,
          }),
        );
      } else if (!start) {
        findings.push(
          makeFinding({
            ruleId: "LOG010",
            category: "Logic",
            severity: "Low",
            title: `${action.name} has no Start node in the extracted flow`,
            detail:
              "The hub could not find the entry node, so the trace for this action starts from whatever came first in the file.",
            remediation:
              "This is usually an extraction depth limit rather than a defect. Re-sync the module from Service Studio to confirm.",
            module: mod.name,
            element: action.name,
          }),
        );
      } else {
        const reachable = new Set<string>();
        const stack = [start.id];
        while (stack.length > 0) {
          const id = stack.pop();
          if (!id || reachable.has(id)) continue;
          reachable.add(id);
          for (const next of byId.get(id)?.targets ?? []) stack.push(next);
        }
        for (const node of nodes) {
          if (reachable.has(node.id) || node.kind === "Comment" || node.kind === "ExceptionHandler") {
            continue;
          }
          findings.push(
            makeFinding({
              ruleId: "LOG009",
              category: "Logic",
              severity: "Medium",
              title: `${node.label} is unreachable`,
              detail: "No path from Start reaches this node, so the work it does never happens.",
              remediation: "Connect it, or remove it.",
              module: mod.name,
              element: action.name,
              node: node.id,
              line: node.line,
            }),
          );
        }
      }

      /* LOG013: an action with a long parameter list */
      const inputs = action.parameters.filter((p) => p.direction === "In").length;
      if (inputs > MANY_INPUTS) {
        findings.push(
          makeFinding({
            ruleId: "LOG013",
            category: "Logic",
            severity: "Low",
            title: `${action.name} takes ${inputs} input parameters`,
            detail:
              "A list this long is easy to call in the wrong order and usually means several concepts are being passed separately.",
            remediation: "Group the related inputs into a structure.",
            module: mod.name,
            element: action.name,
          }),
        );
      }

      /* LOG012: a screen or client action writing data itself */
      if (["ScreenAction", "Client"].includes(action.kind)) {
        const write = nodes.find(writesData);
        if (write) {
          findings.push(
            makeFinding({
              ruleId: "LOG012",
              category: "Logic",
              severity: "Medium",
              title: `${action.name} writes data from the client side`,
              detail:
                "The write is driven from the screen, so the validation and the role check live in the UI and anything calling the same entity another way skips them.",
              remediation:
                "Move the write into a server action that validates, checks the role and logs, and call that from the screen.",
              module: mod.name,
              element: action.name,
              node: write.id,
              line: write.line,
              evidence: (write.entityOps ?? []).map((op) => `${op.op} ${op.entity}`),
            }),
          );
        }
      }

      /* LOG017: the same fetch repeated in one action */
      const seenFetch = new Map<string, FlowNode>();
      for (const node of nodes) {
        const signature = node.aggregate
          ? `agg:${node.aggregate.sources.join(",")}|${(node.aggregate.filters ?? []).join(",")}`
          : node.sql
            ? `sql:${node.sql.query.replace(/\s+/g, " ").trim()}`
            : undefined;
        if (!signature) continue;
        const first = seenFetch.get(signature);
        if (first) {
          findings.push(
            makeFinding({
              ruleId: "LOG017",
              category: "Logic",
              severity: "Low",
              title: `${node.label} repeats the fetch in ${first.label}`,
              detail: "The same data is read twice in one execution of this action.",
              remediation: "Read it once into a local variable and reuse it.",
              module: mod.name,
              element: action.name,
              node: node.id,
              line: node.line,
            }),
          );
        } else {
          seenFetch.set(signature, node);
        }
      }
    }

    /* the same two checks for the aggregates a screen fetches on open */
    for (const screen of mod.screens) {
      for (const agg of screen.aggregates) {
        if (agg.maxRecords === undefined && (agg.filters ?? []).length > 0) {
          findings.push(
            makeFinding({
              ruleId: "LOG002",
              category: "Logic",
              severity: "Medium",
              title: `${agg.name} on ${screen.name} has no Max. Records`,
              detail:
                "The screen's aggregate returns every matching row, so the page gets slower as the data grows.",
              remediation: "Set Max. Records and page the list.",
              module: mod.name,
              element: screen.name,
              node: agg.name,
              evidence: [`sources: ${agg.sources.join(", ")}`],
            }),
          );
        }
        if (agg.sources.length >= WIDE_AGGREGATE_SOURCES) {
          findings.push(
            makeFinding({
              ruleId: "LOG015",
              category: "Logic",
              severity: "Medium",
              title: `${agg.name} on ${screen.name} joins ${agg.sources.length} sources`,
              detail:
                "The screen fetches from this many entities in one aggregate, which is hard for the database to plan and multiplies rows when a join condition is missing.",
              remediation:
                "Split the fetch across blocks, or move it to a SQL node where the joins and indexes are explicit.",
              module: mod.name,
              element: screen.name,
              node: agg.name,
              evidence: agg.sources,
            }),
          );
        }
      }
    }

    /* LOG004: a module with screens and no global exception handling */
    if (mod.screens.length > 0 && mod.hasGlobalExceptionHandler !== true) {
      findings.push(
        makeFinding({
          ruleId: "LOG004",
          category: "Logic",
          severity: "Medium",
          title: `${mod.name} has no module-level exception handler`,
          detail:
            "Any error that no screen action catches reaches the user as the platform's generic error page, with nothing logged that ties it to what they were doing.",
          remediation:
            "Add an OnException handler at module level that logs the error with context and shows a message the user can act on.",
          module: mod.name,
        }),
      );
    }

    findings.push(...unusedPublicLogic(graph, mod));
  }

  return findings;
}

/* LOG011: public logic nothing calls */
function unusedPublicLogic(graph: TraceGraph, mod: OmlModule): Finding[] {
  const findings: Finding[] = [];
  for (const action of mod.actions) {
    if (!action.isPublic || action.kind === "ScreenAction") continue;
    const callers = graph.incoming.get(`${mod.name}.${action.name}`.toLowerCase()) ?? [];
    if (callers.length > 0) continue;
    const declaredBy = [...graph.modules].filter((m) =>
      m.dependencies.some(
        (d) =>
          d.module.toLowerCase() === mod.name.toLowerCase() &&
          (d.elements ?? []).some((e) => e.toLowerCase() === action.name.toLowerCase()),
      ),
    );
    if (declaredBy.length > 0) continue;

    findings.push(
      makeFinding({
        ruleId: "LOG011",
        category: "Logic",
        severity: "Low",
        title: `Public action ${action.name} has no callers`,
        detail:
          "Nothing in the synced portfolio calls it, and no module declares it as a reference. It is either dead code or it is called by something the hub has not seen.",
        remediation:
          "Check the consumers in Service Center or ODC before deleting it; if it is dead, removing it shrinks the module's public surface.",
        module: mod.name,
        element: action.name,
      }),
    );
  }
  return findings;
}

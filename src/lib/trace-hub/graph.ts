import type {
  ActionEl,
  FlowNode,
  LayerRole,
  OmlModule,
  Portfolio,
  ScreenEl,
  TraceHop,
} from "./types";

/**
 * The cross-OML graph.
 *
 * One module on its own says very little: the interesting defects live on the path
 * from a screen in the end-user module, through orchestration, into the core
 * module that owns the entity. This builds that graph once and both the analyzer
 * and the issue investigator read it, so a finding and a suspect always cite the
 * same path.
 */

export interface ElementRef {
  module: string;
  element: string;
  kind: "Screen" | "Block" | "Action";
}

export interface CallEdge {
  from: ElementRef;
  to: ElementRef;
  /** Node in `from` that makes the call; absent for a screen owning its action. */
  nodeId?: string;
  line?: number;
  label: string;
  /** True when the producer module could not be resolved in this portfolio. */
  unresolved?: boolean;
}

export interface GraphElement {
  ref: ElementRef;
  module: OmlModule;
  action?: ActionEl;
  screen?: ScreenEl;
}

/**
 * Architecture Canvas order, so "consumer sits below producer" is a numeric
 * comparison. ODC's App has no rank: it is not a Canvas layer, and ranking it
 * would invite the Canvas rules to judge an ODC asset by a model it does not
 * follow.
 */
const LAYER_RANK: Record<LayerRole, number> = {
  EndUser: 5,
  Orchestration: 4,
  Core: 3,
  Foundation: 2,
  Library: 1,
  Theme: 1,
  App: 0,
  Unknown: 0,
};

export function layerRank(layer: LayerRole): number {
  return LAYER_RANK[layer] ?? 0;
}

/** The part of a module this judgement needs, so a graph node works too. */
export interface ReferenceEnd {
  platform: string;
  kind: string;
  layer: LayerRole;
}

/**
 * Whether a reference points the wrong way for its platform's own model.
 *
 * OutSystems 11 follows the Architecture Canvas, so wrong means up the layer
 * stack. ODC has no Canvas: a reference is wrong when it runs between two apps,
 * which are meant to stay loosely coupled, or from a library to an app, which
 * inverts what a library is for. An app consuming a library is the dependency
 * ODC is designed around and is never wrong.
 */
export function referenceIsWrongWay(consumer: ReferenceEnd, producer: ReferenceEnd): boolean {
  if (consumer.platform !== producer.platform) return true;

  if (consumer.platform === "ODC") {
    const isLibrary = (end: ReferenceEnd) =>
      end.kind === "ODCLibrary" || end.kind === "ODCMobileLibrary" || end.layer === "Library";
    if (isLibrary(producer)) return false;
    return true;
  }

  const consumerRank = layerRank(consumer.layer);
  const producerRank = layerRank(producer.layer);
  return consumerRank > 0 && producerRank > 0 && producerRank > consumerRank;
}

export function refKey(ref: ElementRef): string {
  return `${ref.module}.${ref.element}`.toLowerCase();
}

export interface TraceGraph {
  portfolio: Portfolio;
  modules: OmlModule[];
  moduleByName: Map<string, OmlModule>;
  elements: Map<string, GraphElement>;
  outgoing: Map<string, CallEdge[]>;
  incoming: Map<string, CallEdge[]>;
  /** Entity name (lower case) to the module that declares it. */
  entityOwner: Map<string, { module: OmlModule; entityName: string }>;
  /** Consumer module to producer modules, from the declared references. */
  moduleDeps: Map<string, Set<string>>;
  /** Producer module to the modules that consume it. */
  moduleConsumers: Map<string, Set<string>>;
  /** Module reference cycles, each listed from its lowest name so runs are stable. */
  cycles: string[][];
}

function moduleKey(name: string): string {
  return name.toLowerCase();
}

export function buildGraph(portfolio: Portfolio): TraceGraph {
  const modules = [...portfolio.modules].sort((a, b) => a.name.localeCompare(b.name));
  const moduleByName = new Map<string, OmlModule>();
  for (const mod of modules) moduleByName.set(moduleKey(mod.name), mod);

  const elements = new Map<string, GraphElement>();
  const entityOwner = new Map<string, { module: OmlModule; entityName: string }>();

  for (const mod of modules) {
    for (const screen of mod.screens) {
      const ref: ElementRef = { module: mod.name, element: screen.name, kind: screen.kind };
      elements.set(refKey(ref), { ref, module: mod, screen });
    }
    for (const action of mod.actions) {
      const ref: ElementRef = { module: mod.name, element: action.name, kind: "Action" };
      elements.set(refKey(ref), { ref, module: mod, action });
    }
    for (const entity of mod.entities) {
      if (!entityOwner.has(entity.name.toLowerCase())) {
        entityOwner.set(entity.name.toLowerCase(), { module: mod, entityName: entity.name });
      }
    }
  }

  const outgoing = new Map<string, CallEdge[]>();
  const incoming = new Map<string, CallEdge[]>();

  const addEdge = (edge: CallEdge) => {
    const fromKey = refKey(edge.from);
    const toKey = refKey(edge.to);
    outgoing.set(fromKey, [...(outgoing.get(fromKey) ?? []), edge]);
    incoming.set(toKey, [...(incoming.get(toKey) ?? []), edge]);
  };

  for (const mod of modules) {
    /* a screen owns its screen actions */
    for (const screen of mod.screens) {
      const from: ElementRef = { module: mod.name, element: screen.name, kind: screen.kind };
      for (const actionName of screen.actions) {
        const target = elements.get(refKey({ module: mod.name, element: actionName, kind: "Action" }));
        if (!target) continue;
        addEdge({ from, to: target.ref, label: `${screen.name} runs ${actionName}` });
      }
      // Screen actions may also be declared only by their owner field.
      for (const action of mod.actions) {
        if (action.owner !== screen.name) continue;
        if (screen.actions.includes(action.name)) continue;
        addEdge({
          from,
          to: { module: mod.name, element: action.name, kind: "Action" },
          label: `${screen.name} runs ${action.name}`,
        });
      }
    }

    /* an action calls another action, in this module or a producer module */
    for (const action of mod.actions) {
      const from: ElementRef = { module: mod.name, element: action.name, kind: "Action" };
      for (const node of action.nodes) {
        if (!node.call) continue;
        const producerName = node.call.module ?? mod.name;
        const producer = moduleByName.get(moduleKey(producerName));
        const to: ElementRef = {
          module: producer?.name ?? producerName,
          element: node.call.action,
          kind: "Action",
        };
        addEdge({
          from,
          to,
          nodeId: node.id,
          line: node.line,
          label: `${action.name} calls ${to.module}.${to.element}`,
          unresolved: !elements.has(refKey(to)),
        });
      }
    }
  }

  /* declared module references, plus the references the flows actually make */
  const moduleDeps = new Map<string, Set<string>>();
  const moduleConsumers = new Map<string, Set<string>>();
  const link = (consumer: string, producer: string) => {
    if (consumer.toLowerCase() === producer.toLowerCase()) return;
    const deps = moduleDeps.get(consumer) ?? new Set<string>();
    deps.add(producer);
    moduleDeps.set(consumer, deps);
    const cons = moduleConsumers.get(producer) ?? new Set<string>();
    cons.add(consumer);
    moduleConsumers.set(producer, cons);
  };

  for (const mod of modules) {
    moduleDeps.set(mod.name, moduleDeps.get(mod.name) ?? new Set<string>());
    for (const dep of mod.dependencies) link(mod.name, dep.module);
    for (const action of mod.actions) {
      for (const node of action.nodes) {
        if (node.call?.module) link(mod.name, node.call.module);
        for (const op of node.entityOps ?? []) {
          if (op.entityModule) link(mod.name, op.entityModule);
        }
      }
    }
  }

  return {
    portfolio,
    modules,
    moduleByName,
    elements,
    outgoing,
    incoming,
    entityOwner,
    moduleDeps,
    moduleConsumers,
    cycles: findCycles(moduleDeps),
  };
}

/** Every simple cycle in the module reference graph, de-duplicated by rotation. */
export function findCycles(deps: Map<string, Set<string>>): string[][] {
  const result: string[][] = [];
  const seen = new Set<string>();
  const stack: string[] = [];
  const onStack = new Set<string>();

  const visit = (node: string) => {
    stack.push(node);
    onStack.add(node);
    for (const next of [...(deps.get(node) ?? [])].sort()) {
      if (onStack.has(next)) {
        const start = stack.indexOf(next);
        if (start >= 0) {
          const cycle = stack.slice(start);
          // Rotate so the lowest name leads, which makes the signature stable.
          const min = cycle.reduce((a, b) => (a.localeCompare(b) <= 0 ? a : b));
          const offset = cycle.indexOf(min);
          const rotated = [...cycle.slice(offset), ...cycle.slice(0, offset)];
          const signature = rotated.join(">");
          if (!seen.has(signature)) {
            seen.add(signature);
            result.push(rotated);
          }
        }
        continue;
      }
      if (!deps.has(next)) continue;
      visit(next);
    }
    stack.pop();
    onStack.delete(node);
  };

  for (const node of [...deps.keys()].sort()) visit(node);
  return result;
}

export function hopFor(graph: TraceGraph, ref: ElementRef, node?: FlowNode): TraceHop {
  const element = graph.elements.get(refKey(ref));
  return {
    module: ref.module,
    element: ref.element,
    node: node?.label,
    kind: node ? node.kind : (element?.screen ? element.screen.kind : "Action"),
    line: node?.line,
  };
}

export interface EntryPath {
  /** Screen or timer the path starts from. */
  entry: TraceHop;
  hops: TraceHop[];
}

/**
 * Walks the call graph backwards from an element to the screens, timers and
 * exposed endpoints that can reach it. These are the entry points an engineer
 * needs in order to reproduce an issue, and the hub never guesses them.
 */
export function entryPaths(graph: TraceGraph, target: ElementRef, limit = 6): EntryPath[] {
  const startKey = refKey(target);
  const paths: EntryPath[] = [];
  const visited = new Set<string>();

  const walk = (key: string, chain: CallEdge[]) => {
    if (paths.length >= limit || chain.length > 8) return;
    const callers = graph.incoming.get(key) ?? [];
    const element = graph.elements.get(key);
    const isEntry =
      callers.length === 0 ||
      element?.screen !== undefined ||
      element?.action?.kind === "Timer";

    if (isEntry) {
      const hops: TraceHop[] = [];
      for (const edge of [...chain].reverse()) {
        hops.push({
          module: edge.from.module,
          element: edge.from.element,
          node: edge.nodeId,
          kind: edge.from.kind === "Action" ? "Action" : edge.from.kind,
          line: edge.line,
          detail: edge.label,
        });
      }
      hops.push({
        module: target.module,
        element: target.element,
        kind: target.kind,
      });
      const head = hops[0];
      paths.push({
        entry: head,
        hops,
      });
      if (callers.length === 0) return;
    }

    for (const edge of callers) {
      const callerKey = refKey(edge.from);
      const guard = `${callerKey}>${key}`;
      if (visited.has(guard)) continue;
      visited.add(guard);
      walk(callerKey, [...chain, edge]);
    }
  };

  walk(startKey, []);
  return paths;
}

/** Screens that can reach an element, with whether any of them is anonymous. */
export function reachingScreens(
  graph: TraceGraph,
  target: ElementRef,
): { screen: ScreenEl; module: OmlModule }[] {
  const out: { screen: ScreenEl; module: OmlModule }[] = [];
  const seen = new Set<string>();

  const walk = (key: string, depth: number) => {
    if (depth > 8) return;
    for (const edge of graph.incoming.get(key) ?? []) {
      const callerKey = refKey(edge.from);
      if (seen.has(callerKey)) continue;
      seen.add(callerKey);
      const caller = graph.elements.get(callerKey);
      if (caller?.screen) {
        out.push({ screen: caller.screen, module: caller.module });
        continue;
      }
      walk(callerKey, depth + 1);
    }
  };

  walk(refKey(target), 0);
  return out;
}

/** Nodes of an element, in flow order, so findings can cite a stable line. */
export function nodesOf(element: GraphElement): FlowNode[] {
  return [...(element.action?.nodes ?? [])].sort((a, b) => a.line - b.line);
}

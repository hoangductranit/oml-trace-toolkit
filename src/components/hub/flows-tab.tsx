"use client";

import { useCallback, useMemo, useState } from "react";
import { ChevronRight, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { LAYER_CLASS, SEVERITY_CLASS, num, type Finding } from "./lib";
import { useHubData } from "./use-hub-data";

interface EntityOp {
  entity: string;
  entityModule?: string;
  op: string;
}

interface FlowNode {
  id: string;
  kind: string;
  label: string;
  line: number;
  targets: string[];
  parentId?: string;
  sql?: { name: string; query: string; parameters?: string[]; expandInline?: string[]; maxRecords?: number };
  aggregate?: { name: string; sources: string[]; filters?: string[]; maxRecords?: number; attributes?: string[] };
  script?: { name: string; code?: string; extracted: boolean; reason?: string };
  call?: { module?: string; action: string };
  rest?: { endpoint: string; method: string; isExposed?: boolean };
  entityOps?: EntityOp[];
  rolesChecked?: string[];
  note?: string;
}

interface ModuleSummary {
  name: string;
  platform: string;
  layer: string;
  kind: string;
  counts: Record<string, number>;
}

interface ModuleDetail {
  name: string;
  platform: string;
  layer: string;
  screens: { name: string; kind: string; roles: string[]; anonymous?: boolean; actions: string[] }[];
  actions: { name: string; kind: string; isPublic: boolean; owner?: string; nodes: FlowNode[] }[];
  extractionGaps: { area: string; reason: string; remedy?: string }[];
}

interface TraceHop {
  module: string;
  element: string;
  node?: string;
  kind: string;
  line?: number;
  layer?: string;
  findings: number;
  riskScore: number;
  worst?: string;
}

interface TraceResult {
  target: { module: string; element: string; kind: string };
  layer: string;
  platform: string;
  nodes: FlowNode[];
  roles: string[];
  isPublic: boolean;
  description?: string;
  callers: { module: string; element: string }[];
  callees: { module: string; element: string; line?: number }[];
  paths: { entry: TraceHop; hops: TraceHop[] }[];
  findings: Finding[];
}

const KIND_COLOR: Record<string, string> = {
  Start: "bg-emerald-500",
  End: "bg-zinc-400",
  SQL: "bg-indigo-500",
  Aggregate: "bg-indigo-400",
  JavaScript: "bg-yellow-500",
  If: "bg-sky-500",
  Switch: "bg-sky-500",
  ForEach: "bg-violet-500",
  Assign: "bg-zinc-400",
  RunServerAction: "bg-blue-500",
  RunClientAction: "bg-blue-400",
  EntityAction: "bg-teal-500",
  RestCall: "bg-orange-500",
  Commit: "bg-emerald-600",
  Rollback: "bg-red-500",
  RaiseException: "bg-red-500",
  ExceptionHandler: "bg-amber-500",
  Message: "bg-zinc-400",
  Destination: "bg-pink-500",
};

export function FlowsTab({
  target,
  onTargetChange,
}: {
  target: string | null;
  onTargetChange: (target: string | null) => void;
}) {
  const [filter, setFilter] = useState("");
  const [nodeId, setNodeId] = useState<string | null>(null);

  const moduleList = useHubData<{ modules: ModuleSummary[] }>("/api/hub/modules");

  // With nothing picked yet the first module stands in, so the tab never opens
  // on an empty pane.
  const moduleName = target?.includes(".")
    ? target.slice(0, target.lastIndexOf("."))
    : (target ?? moduleList.data?.modules[0]?.name ?? null);
  const elementName = target?.includes(".") ? target.slice(target.lastIndexOf(".") + 1) : undefined;

  const moduleDetail = useHubData<{ module: ModuleDetail }>(
    moduleName ? `/api/hub/modules?name=${encodeURIComponent(moduleName)}` : null,
  );
  const traced = useHubData<TraceResult>(
    target && elementName ? `/api/hub/trace?target=${encodeURIComponent(target)}` : null,
  );

  const modules = moduleList.data?.modules ?? null;
  const detail = moduleDetail.data?.module ?? null;
  const trace = traced.data;
  const error = moduleList.error ?? moduleDetail.error ?? traced.error;
  const selectedNode =
    trace?.nodes.find((node) => node.id === nodeId) ?? trace?.nodes[0] ?? null;

  const select = useCallback(
    (next: string) => {
      setNodeId(null);
      onTargetChange(next);
    },
    [onTargetChange],
  );

  const elements = useMemo(() => {
    if (!detail) return [];
    const needle = filter.trim().toLowerCase();
    const all = [
      ...detail.screens.map((screen) => ({
        name: screen.name,
        kind: screen.kind,
        meta: screen.anonymous ? "anonymous" : screen.roles.join(", ") || "no role",
      })),
      ...detail.actions.map((action) => ({
        name: action.name,
        kind: action.kind,
        meta: `${action.nodes.length} node${action.nodes.length === 1 ? "" : "s"}${action.owner ? ` · ${action.owner}` : ""}`,
      })),
    ];
    return needle ? all.filter((item) => item.name.toLowerCase().includes(needle)) : all;
  }, [detail, filter]);

  if (error) return <Card><CardContent className="text-destructive py-6 text-sm">{error}</CardContent></Card>;

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <div className="space-y-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Modules</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            {(modules ?? []).map((module) => (
              <button
                key={module.name}
                type="button"
                onClick={() => select(module.name)}
                className={`block w-full rounded-md px-2 py-1.5 text-left text-sm transition-colors ${
                  moduleName === module.name ? "bg-accent" : "hover:bg-accent/50"
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{module.name}</span>
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] ring-1 ring-inset ${LAYER_CLASS[module.layer] ?? LAYER_CLASS.Unknown}`}
                  >
                    {module.layer}
                  </span>
                </span>
                <span className="text-muted-foreground text-xs">
                  {module.platform} · {num(module.counts.actions)} flows · {num(module.counts.screens)} screens
                </span>
              </button>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Elements</CardTitle>
            <CardDescription>{moduleName ?? "pick a module"}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <Input
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="Filter elements…"
              className="h-8"
            />
            <div className="max-h-[420px] space-y-0.5 overflow-y-auto">
              {detail === null ? (
                <p className="text-muted-foreground flex items-center gap-2 py-3 text-sm">
                  <Loader2 className="size-3.5 animate-spin" /> loading…
                </p>
              ) : (
                elements.map((element) => (
                  <button
                    key={`${element.kind}-${element.name}`}
                    type="button"
                    onClick={() => select(`${moduleName}.${element.name}`)}
                    className={`block w-full rounded-md px-2 py-1 text-left text-sm transition-colors ${
                      elementName === element.name ? "bg-accent" : "hover:bg-accent/50"
                    }`}
                  >
                    <span className="truncate">{element.name}</span>
                    <span className="text-muted-foreground block truncate text-xs">
                      {element.kind} · {element.meta}
                    </span>
                  </button>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        {!elementName ? (
          <Card>
            <CardContent className="py-12 text-center text-sm">
              <p className="font-medium">Pick an element to trace it.</p>
              <p className="text-muted-foreground pt-1">
                The hub draws the flow, the node detail and every path that reaches it across modules.
              </p>
            </CardContent>
          </Card>
        ) : !trace ? (
          <Card>
            <CardContent className="text-muted-foreground flex items-center gap-2 py-12 text-sm">
              <Loader2 className="size-4 animate-spin" /> Tracing {target}…
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">
                      {trace.target.module}.{trace.target.element}
                    </CardTitle>
                    <CardDescription>
                      {trace.target.kind} · {trace.platform} · {trace.layer}
                      {trace.isPublic ? " · public" : ""}
                      {trace.roles.length > 0 ? ` · roles: ${trace.roles.join(", ")}` : ""}
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {trace.findings.slice(0, 4).map((finding) => (
                      <span
                        key={finding.id}
                        title={finding.title}
                        className={`rounded-full px-2 py-0.5 text-xs ring-1 ring-inset ${SEVERITY_CLASS[finding.severity]}`}
                      >
                        {finding.ruleId}
                      </span>
                    ))}
                  </div>
                </div>
              </CardHeader>
              {trace.description ? (
                <CardContent className="pt-0 text-sm">{trace.description}</CardContent>
              ) : null}
            </Card>

            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">Flow</CardTitle>
                  <CardDescription>
                    {trace.nodes.length > 0
                      ? "Each step as the module stores it; indentation follows the branch it sits in."
                      : "This element has no readable flow in the cache."}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-1">
                  {trace.nodes.map((node) => {
                    const nodeFindings = trace.findings.filter((finding) => finding.node === node.label || finding.line === node.line);
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => setNodeId(node.id)}
                        style={{ paddingLeft: node.parentId ? 28 : 8 }}
                        className={`flex w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left text-sm transition-colors ${
                          selectedNode?.id === node.id ? "bg-accent" : "hover:bg-accent/50"
                        }`}
                      >
                        <span className="text-muted-foreground w-6 shrink-0 font-mono text-xs">{node.line}</span>
                        <span className={`size-2 shrink-0 rounded-full ${KIND_COLOR[node.kind] ?? "bg-zinc-400"}`} />
                        <span className="min-w-0 flex-1 truncate">{node.label}</span>
                        <span className="text-muted-foreground shrink-0 text-xs">{node.kind}</span>
                        {nodeFindings.length > 0 ? (
                          <span className="shrink-0 rounded-full bg-red-600/15 px-1.5 text-xs text-red-700 dark:text-red-300">
                            {nodeFindings.length}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">Inspector</CardTitle>
                  <CardDescription>{selectedNode ? selectedNode.label : "no step selected"}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  {selectedNode ? <NodeInspector node={selectedNode} /> : <p className="text-muted-foreground">Pick a step on the left.</p>}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">Paths that reach this element</CardTitle>
                <CardDescription>
                  Every entry point the cache knows about, with the risk each hop carries. Bars are
                  weighted findings, not timings: a static read has no clock.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {trace.paths.length === 0 ? (
                  <p className="text-muted-foreground text-sm">
                    Nothing in the cache calls this element. It is either an entry point itself, or its
                    caller lives in a module that has not been synced.
                  </p>
                ) : (
                  trace.paths.map((path, index) => {
                    const worst = Math.max(1, ...path.hops.map((hop) => hop.riskScore));
                    return (
                      <div key={`${path.entry.module}.${path.entry.element}-${index}`} className="space-y-1.5">
                        <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
                          from {path.entry.module}.{path.entry.element}
                        </p>
                        {path.hops.map((hop, hopIndex) => (
                          <div
                            key={`${hop.module}.${hop.element}-${hopIndex}`}
                            className="flex items-center gap-2"
                            style={{ paddingLeft: hopIndex * 14 }}
                          >
                            {hopIndex > 0 ? <ChevronRight className="text-muted-foreground size-3.5 shrink-0" /> : null}
                            <button
                              type="button"
                              onClick={() => select(`${hop.module}.${hop.element}`)}
                              className="hover:underline shrink-0 text-sm underline-offset-4"
                            >
                              <span className="text-muted-foreground">{hop.module}.</span>
                              {hop.element}
                              {hop.node ? <span className="text-muted-foreground"> / {hop.node}</span> : null}
                            </button>
                            <span className="bg-muted h-1.5 min-w-8 flex-1 overflow-hidden rounded-full">
                              <span
                                className="block h-full rounded-full bg-red-600/70"
                                style={{ width: `${(hop.riskScore / worst) * 100}%` }}
                              />
                            </span>
                            <span className="text-muted-foreground w-20 shrink-0 text-right font-mono text-xs">
                              {hop.findings} finding{hop.findings === 1 ? "" : "s"}
                            </span>
                          </div>
                        ))}
                      </div>
                    );
                  })
                )}
                <Separator />
                <div className="flex flex-wrap gap-2">
                  {trace.callees.map((callee) => (
                    <Button
                      key={`${callee.module}.${callee.element}`}
                      size="sm"
                      variant="outline"
                      onClick={() => select(`${callee.module}.${callee.element}`)}
                    >
                      calls {callee.module}.{callee.element}
                    </Button>
                  ))}
                </div>
              </CardContent>
            </Card>
          </>
        )}

        {detail?.extractionGaps.length ? (
          <Card className="border-amber-500/40">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Not readable in this module</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {detail.extractionGaps.map((gap) => (
                <p key={gap.area}>
                  <span className="font-medium">{gap.area}</span>
                  <span className="text-muted-foreground"> — {gap.reason}</span>
                </p>
              ))}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function NodeInspector({ node }: { node: FlowNode }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="secondary">{node.kind}</Badge>
        <Badge variant="outline">step {node.line}</Badge>
        {node.rolesChecked?.map((role) => (
          <Badge key={role} variant="outline">
            checks {role}
          </Badge>
        ))}
      </div>

      {node.note ? <p className="text-muted-foreground">{node.note}</p> : null}

      {node.call ? (
        <p>
          Calls <span className="font-medium">{node.call.module ? `${node.call.module}.` : ""}{node.call.action}</span>
        </p>
      ) : null}

      {node.rest ? (
        <p>
          {node.rest.isExposed ? "Exposes" : "Consumes"}{" "}
          <span className="font-mono text-xs">
            {node.rest.method} {node.rest.endpoint}
          </span>
        </p>
      ) : null}

      {node.entityOps?.length ? (
        <div>
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">Data</p>
          <ul className="space-y-0.5 pt-1">
            {node.entityOps.map((op, index) => (
              <li key={`${op.entity}-${index}`} className="font-mono text-xs">
                {op.op} {op.entityModule ? `${op.entityModule}.` : ""}
                {op.entity}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {node.aggregate ? (
        <div>
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">Aggregate</p>
          <p className="pt-1">
            {node.aggregate.sources.length} source{node.aggregate.sources.length === 1 ? "" : "s"}:{" "}
            {node.aggregate.sources.join(", ")}
          </p>
          <p className="text-muted-foreground">
            {node.aggregate.filters?.length
              ? `filters: ${node.aggregate.filters.join("; ")}`
              : "no filter"}
            {node.aggregate.maxRecords ? ` · max ${node.aggregate.maxRecords}` : " · no Max. Records"}
          </p>
        </div>
      ) : null}

      {node.sql ? (
        <div>
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
            SQL {node.sql.expandInline?.length ? "· Expand Inline" : ""}
          </p>
          <pre className="bg-muted/60 mt-1 max-h-56 overflow-auto rounded-md p-2.5 font-mono text-xs leading-relaxed">
            {node.sql.query}
          </pre>
          <p className="text-muted-foreground pt-1 text-xs">
            {node.sql.parameters?.length ? `parameters: ${node.sql.parameters.join(", ")}` : "no parameters"}
            {node.sql.expandInline?.length ? ` · inline: ${node.sql.expandInline.join(", ")}` : ""}
            {node.sql.maxRecords ? ` · max ${node.sql.maxRecords}` : ""}
          </p>
        </div>
      ) : null}

      {node.script ? (
        <div>
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">JavaScript</p>
          {node.script.extracted && node.script.code ? (
            <pre className="bg-muted/60 mt-1 max-h-56 overflow-auto rounded-md p-2.5 font-mono text-xs leading-relaxed">
              {node.script.code}
            </pre>
          ) : (
            <p className="text-muted-foreground pt-1">
              {node.script.reason ?? "The script could not be read from this source."}
            </p>
          )}
        </div>
      ) : null}
    </>
  );
}

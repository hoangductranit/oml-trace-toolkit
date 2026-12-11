"use client";

import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LAYER_CLASS, num } from "./lib";
import { useHubData } from "./use-hub-data";
import { MODULE_KIND_LABEL } from "@/lib/trace-hub/parsers/platform-detect";
import type { ModuleKind } from "@/lib/trace-hub/types";

interface GraphNode {
  name: string;
  platform: string;
  layer: string;
  kind: string;
  rank: number;
  elements: number;
  nodeCount: number;
  consumers: string[];
  riskScore: number;
  findings: number;
  gaps: number;
}

interface GraphEdge {
  from: string;
  to: string;
  kind: string;
  elements: string[];
  cyclic: boolean;
  wrongWay: boolean;
  unresolved: boolean;
}

interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
  cycles: string[][];
}

/**
 * Top to bottom: consumers above producers. The first four are OutSystems 11
 * Architecture Canvas layers; App and Library are ODC's own two kinds, which is
 * the whole of ODC's model.
 */
const LAYER_ORDER = [
  "EndUser",
  "Orchestration",
  "Core",
  "Foundation",
  "App",
  "Library",
  "Theme",
  "Unknown",
];
const BOX_W = 168;
const BOX_H = 62;
const GAP_X = 34;
const GAP_Y = 96;

export function ArchitectureTab({
  onOpenModule,
  onFilterFindings,
}: {
  onOpenModule: (module: string) => void;
  onFilterFindings: (module: string) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const { data, error } = useHubData<GraphData>("/api/hub/graph");

  const layout = useMemo(() => {
    if (!data) return null;
    const rows = LAYER_ORDER.map((layer) => data.nodes.filter((node) => node.layer === layer)).filter(
      (row) => row.length > 0,
    );
    const widest = Math.max(1, ...rows.map((row) => row.length));
    const width = widest * BOX_W + (widest - 1) * GAP_X + 160;
    const positions = new Map<string, { x: number; y: number; node: GraphNode }>();

    rows.forEach((row, rowIndex) => {
      const rowWidth = row.length * BOX_W + (row.length - 1) * GAP_X;
      const startX = (width - rowWidth) / 2;
      row.forEach((node, index) => {
        positions.set(node.name, {
          x: startX + index * (BOX_W + GAP_X),
          y: 28 + rowIndex * GAP_Y,
          node,
        });
      });
    });

    return {
      width,
      height: rows.length * GAP_Y + 40,
      rows: rows.map((row, index) => ({ layer: row[0].layer, y: 28 + index * GAP_Y })),
      positions,
    };
  }, [data]);

  if (error) return <Card><CardContent className="text-destructive py-6 text-sm">{error}</CardContent></Card>;
  if (!data || !layout) {
    return (
      <Card>
        <CardContent className="text-muted-foreground flex items-center gap-2 py-10 text-sm">
          <Loader2 className="size-4 animate-spin" /> Laying out the module graph…
        </CardContent>
      </Card>
    );
  }

  const totalElements = Math.max(1, data.nodes.reduce((sum, node) => sum + node.elements, 0));
  const worstRisk = Math.max(1, ...data.nodes.map((node) => node.riskScore));

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">Module dependencies</CardTitle>
          <CardDescription>
            Consumers sit above their producers, and each platform is read by its own model:
            OutSystems 11 by the Architecture Canvas, ODC by apps and libraries. A red arrow points
            the wrong way for that model — up the canvas on O11, or between two ODC apps, which are
            meant to stay loosely coupled. An ODC app consuming a library is the strong dependency
            ODC is built around, so it is drawn plain. A dashed arrow belongs to a reference cycle.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              width={layout.width}
              height={layout.height}
              className="h-auto max-w-full"
              role="img"
              aria-label="Module dependency graph grouped by architecture layer"
            >
              <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" className="fill-muted-foreground" />
                </marker>
                <marker id="arrow-bad" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#dc2626" />
                </marker>
              </defs>

              {layout.rows.map((row) => (
                <text
                  key={row.layer}
                  x={8}
                  y={row.y + BOX_H / 2}
                  className="fill-muted-foreground text-[11px]"
                >
                  {row.layer}
                </text>
              ))}

              {data.edges.map((edge, index) => {
                const from = layout.positions.get(edge.from);
                const to = layout.positions.get(edge.to);
                if (!from || !to) return null;
                const bad = edge.wrongWay || edge.cyclic;
                const dim = hover !== null && hover !== edge.from && hover !== edge.to;
                const x1 = from.x + BOX_W / 2;
                const y1 = from.y;
                const x2 = to.x + BOX_W / 2;
                const y2 = to.y + BOX_H;
                const mid = (y1 + y2) / 2;
                return (
                  <path
                    key={`${edge.from}-${edge.to}-${index}`}
                    d={`M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}`}
                    fill="none"
                    stroke={bad ? "#dc2626" : "currentColor"}
                    className={bad ? "" : "text-muted-foreground/50"}
                    strokeWidth={bad ? 1.8 : 1.2}
                    strokeDasharray={edge.cyclic ? "5 4" : undefined}
                    markerEnd={bad ? "url(#arrow-bad)" : "url(#arrow)"}
                    opacity={dim ? 0.15 : 1}
                  />
                );
              })}

              {[...layout.positions.values()].map(({ x, y, node }) => (
                <g
                  key={node.name}
                  transform={`translate(${x},${y})`}
                  onMouseEnter={() => setHover(node.name)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => onOpenModule(node.name)}
                  className="cursor-pointer"
                >
                  <rect
                    width={BOX_W}
                    height={BOX_H}
                    rx={8}
                    className="fill-card stroke-border"
                    strokeWidth={hover === node.name ? 2 : 1}
                  />
                  <text x={10} y={21} className="fill-foreground text-[12px] font-medium">
                    {node.name}
                  </text>
                  <text x={10} y={37} className="fill-muted-foreground text-[10px]">
                    {node.platform} · {MODULE_KIND_LABEL[node.kind as ModuleKind] ?? node.kind}
                  </text>
                  <text x={10} y={52} className="fill-muted-foreground text-[10px]">
                    {node.elements} elements · {node.findings} findings
                    {node.gaps > 0 ? ` · ${node.gaps} gap${node.gaps === 1 ? "" : "s"}` : ""}
                  </text>
                  <rect
                    x={BOX_W - 6}
                    y={6}
                    width={4}
                    height={BOX_H - 12}
                    rx={2}
                    fill={node.riskScore > worstRisk * 0.66 ? "#dc2626" : node.riskScore > worstRisk * 0.33 ? "#f59e0b" : "#10b981"}
                  />
                </g>
              ))}
            </svg>
          </div>
          {data.cycles.length > 0 ? (
            <p className="text-destructive pt-3 text-sm">
              Reference cycle{data.cycles.length === 1 ? "" : "s"}:{" "}
              {data.cycles.map((cycle) => cycle.join(" → ")).join("; ")}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Proportion of the model per module</CardTitle>
            <CardDescription>Screens, actions, entities, structures and endpoints</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {[...data.nodes]
              .sort((a, b) => b.elements - a.elements)
              .map((node) => (
                <button
                  key={node.name}
                  type="button"
                  onClick={() => onOpenModule(node.name)}
                  className="block w-full text-left"
                >
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="flex items-center gap-2">
                      {node.name}
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] ring-1 ring-inset ${LAYER_CLASS[node.layer] ?? LAYER_CLASS.Unknown}`}
                      >
                        {node.layer}
                      </span>
                    </span>
                    <span className="text-muted-foreground font-mono text-xs">
                      {num(node.elements)} · {Math.round((node.elements / totalElements) * 100)}%
                    </span>
                  </div>
                  <div className="bg-muted mt-1 h-2 w-full overflow-hidden rounded-full">
                    <div
                      className="bg-foreground/70 h-full rounded-full"
                      style={{ width: `${(node.elements / totalElements) * 100}%` }}
                    />
                  </div>
                </button>
              ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Risk per module</CardTitle>
            <CardDescription>
              Findings weighted by severity, so the module to look at first is obvious
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {[...data.nodes]
              .sort((a, b) => b.riskScore - a.riskScore)
              .map((node) => (
                <button
                  key={node.name}
                  type="button"
                  onClick={() => onFilterFindings(node.name)}
                  className="block w-full text-left"
                >
                  <div className="flex items-baseline justify-between text-sm">
                    <span>{node.name}</span>
                    <span className="text-muted-foreground font-mono text-xs">
                      {num(node.findings)} findings
                    </span>
                  </div>
                  <div className="bg-muted mt-1 h-2 w-full overflow-hidden rounded-full">
                    <div
                      className="h-full rounded-full bg-red-600/80"
                      style={{ width: `${(node.riskScore / worstRisk) * 100}%` }}
                    />
                  </div>
                </button>
              ))}
            <div className="flex flex-wrap gap-2 pt-1">
              {data.nodes
                .filter((node) => node.consumers.length === 0)
                .map((node) => (
                  <Badge key={node.name} variant="outline">
                    {node.name}: nothing consumes it
                  </Badge>
                ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

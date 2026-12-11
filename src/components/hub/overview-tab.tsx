"use client";

import { useState } from "react";
import { AlertTriangle, FileWarning, Loader2, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  CATEGORIES,
  CATEGORY_LABEL,
  SEVERITIES,
  SEVERITY_FILL,
  countsBy,
  num,
  postJson,
  type Category,
  type Overview,
  type Severity,
} from "./lib";
import { TokenMeter } from "./token-meter";

const COUNT_LABELS: [string, string][] = [
  ["modules", "Modules"],
  ["screens", "Screens"],
  ["blocks", "Blocks"],
  ["actions", "Actions & flows"],
  ["entities", "Entities"],
  ["nodes", "Flow nodes"],
  ["restEndpoints", "REST endpoints"],
  ["sqlFragments", "SQL queries"],
  ["jsFragments", "JavaScript files"],
  ["cssFragments", "CSS files"],
];

export function OverviewTab({
  overview,
  onRefresh,
  onJumpToFindings,
}: {
  overview: Overview;
  onRefresh: () => Promise<void>;
  onJumpToFindings: (filter: { severity?: string; category?: string }) => void;
}) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const counts = overview.counts ?? {};
  const bySeverity = countsBy<Severity>(overview.findingsBySeverity, "severity");
  const byCategory = countsBy<Category>(overview.findingsByCategory, "category");
  const totalFindings = counts.findings ?? 0;
  const worstCategory = Math.max(1, ...CATEGORIES.map((c) => byCategory[c] ?? 0));

  async function reAudit() {
    setRunning(true);
    setError(null);
    try {
      await postJson("/api/hub/analyze", {});
      await onRefresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <TokenMeter tokens={overview.tokens} />
        </div>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Audit</CardTitle>
            <CardDescription>
              {num(totalFindings)} findings across {num(counts.modules)} modules
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {SEVERITIES.map((severity) => (
                <button
                  key={severity}
                  type="button"
                  onClick={() => onJumpToFindings({ severity })}
                  className="hover:bg-accent flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-sm transition-colors"
                >
                  <span className={`size-2.5 rounded-full ${SEVERITY_FILL[severity]}`} />
                  <span className="text-muted-foreground">{severity}</span>
                  <span className="font-mono font-medium">{num(bySeverity[severity])}</span>
                </button>
              ))}
            </div>
            <Button onClick={reAudit} disabled={running} size="sm" variant="secondary">
              {running ? <Loader2 className="animate-spin" /> : <RefreshCw />}
              Re-run audit
            </Button>
            {error ? <p className="text-destructive text-sm">{error}</p> : null}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">What the cache holds</CardTitle>
            <CardDescription>
              {overview.portfolio?.host
                ? `${overview.portfolio.host} · ${overview.portfolio.stage ?? "unknown stage"}`
                : overview.portfolio?.stage
                  ? `Imported from local files · exported from ${overview.portfolio.stage}`
                  : "Imported from local files"}
              {overview.lastSync
                ? ` · last refreshed ${new Date(overview.lastSync.at).toLocaleString()}`
                : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-5">
              {COUNT_LABELS.map(([key, label]) => (
                <div key={key}>
                  <dd className="font-mono text-2xl leading-tight">{num(counts[key])}</dd>
                  <dt className="text-muted-foreground text-xs">{label}</dt>
                </div>
              ))}
            </dl>
            <Separator className="my-4" />
            <div className="flex flex-wrap gap-2">
              {(overview.platforms ?? []).map((row) => (
                <Badge key={row.platform} variant="secondary">
                  {row.platform}: {num(row.modules)} module{row.modules === 1 ? "" : "s"}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Findings by area</CardTitle>
            <CardDescription>Click an area to filter the audit</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {CATEGORIES.map((category) => {
              const value = byCategory[category] ?? 0;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => onJumpToFindings({ category })}
                  className="group block w-full text-left"
                >
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="group-hover:text-foreground text-muted-foreground">
                      {CATEGORY_LABEL[category]}
                    </span>
                    <span className="font-mono">{num(value)}</span>
                  </div>
                  <div className="bg-muted mt-1 h-1.5 w-full overflow-hidden rounded-full">
                    <div
                      className="bg-foreground/70 h-full rounded-full"
                      style={{ width: `${(value / worstCategory) * 100}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <FileWarning className="size-4" /> What could not be read
            </CardTitle>
            <CardDescription>
              {overview.gaps?.length
                ? "The hub reports gaps instead of guessing past them."
                : "Every module in the cache was read in full."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {(overview.gaps ?? []).map((gap, index) => (
              <div key={`${gap.module}-${index}`} className="text-sm">
                <p className="font-medium">
                  {gap.module} <span className="text-muted-foreground">· {gap.area}</span>
                </p>
                <p className="text-muted-foreground">{gap.reason}</p>
                {gap.remedy ? (
                  <p className="text-muted-foreground flex gap-1.5 pt-0.5">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                    {gap.remedy}
                  </p>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Where each module came from</CardTitle>
            <CardDescription>Revision and digest, so a stale module is obvious</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {(overview.sources ?? []).map((source) => (
                <li key={source.moduleName} className="flex items-baseline justify-between gap-3 py-1.5">
                  <span className="font-medium">{source.moduleName}</span>
                  <span className="text-muted-foreground font-mono text-xs">
                    rev {source.revision ?? "?"} · {source.sourceKind ?? "unknown"}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

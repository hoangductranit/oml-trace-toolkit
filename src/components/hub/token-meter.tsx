"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { num, type Overview } from "./lib";

/**
 * The reason the hub exists: everything on screen was produced by reading a
 * local SQLite cache, so no part of the model was ever sent to a model.
 */
export function TokenMeter({ tokens }: { tokens: Overview["tokens"] }) {
  const spent = tokens?.aiTokensUsed ?? 0;
  const raw = tokens?.rawMcpEstimate ?? 0;
  const windows = tokens?.contextWindowShare ?? 0;

  return (
    <Card className="border-emerald-500/30 bg-emerald-500/5">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-baseline justify-between text-sm font-medium">
          <span>AI tokens spent on this analysis</span>
          <span className="font-mono text-3xl text-emerald-600 dark:text-emerald-400">{num(spent)}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Progress value={raw > 0 ? Math.min(100, (spent / raw) * 100) : 0} className="h-2" />
        <p className="text-muted-foreground text-sm">
          Putting this model into a prompt instead would cost about{" "}
          <span className="text-foreground font-medium">{num(raw)}</span> tokens, or{" "}
          <span className="text-foreground font-medium">{windows.toFixed(2)}</span> of a 200,000-token
          context window. Parsing, indexing, the audit and the investigator all run locally.
        </p>
      </CardContent>
    </Card>
  );
}

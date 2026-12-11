"use client";

import { useState } from "react";
import { ArrowRight, Loader2, Search, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { SEVERITY_CLASS, postJson, type Category, type Severity } from "./lib";

interface TraceHop {
  module: string;
  element: string;
  node?: string;
  kind: string;
  line?: number;
  detail?: string;
}

interface Suspect {
  rank: number;
  confidence: number;
  title: string;
  why: string;
  module: string;
  element?: string;
  node?: string;
  line?: number;
  category: Category;
  severity: Severity;
  snippet?: string;
  trace: TraceHop[];
  assumptions: string[];
  verify: string[];
  findingIds: string[];
}

interface Investigation {
  issue: string;
  symptomClasses: string[];
  keywords: string[];
  scopeModules: string[];
  entryPoints: TraceHop[];
  suspects: Suspect[];
  notes: string[];
  aiTokensUsed: number;
}

const EXAMPLES = [
  "Deleting a claim sometimes deletes the claimant too, and users without the Adjuster role can reach the delete button.",
  "The claim list takes 40 seconds to open after we loaded last year's data, and it times out on the dashboard.",
  "The amount column is cut off on mobile and the status colour is wrong in dark mode.",
  "Claim totals on the portal do not match the ones in the back office after a status change.",
];

export function InvestigatorTab({ onOpenElement }: { onOpenElement: (target: string) => void }) {
  const [issue, setIssue] = useState("");
  const [result, setResult] = useState<Investigation | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(text = issue) {
    const trimmed = text.trim();
    if (trimmed.length < 8) {
      setError("Describe the issue in a sentence or two: what happens, where, and for whom.");
      return;
    }
    setRunning(true);
    setError(null);
    try {
      setResult(await postJson<Investigation>("/api/hub/investigate", { issue: trimmed }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium">Describe the issue</CardTitle>
          <CardDescription>
            Plain words are enough. The hub matches the symptom against the modules it has read and
            ranks the places that could produce it, with the cross-module path to each one. No AI
            tokens are spent.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            value={issue}
            onChange={(event) => setIssue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void run();
            }}
            rows={4}
            placeholder="Users report that deleting a claim also removes the claimant, and the delete button is reachable without a role."
            className="resize-y font-normal"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => void run()} disabled={running}>
              {running ? <Loader2 className="animate-spin" /> : <Search />}
              Investigate
            </Button>
            <span className="text-muted-foreground text-xs">Ctrl/Cmd + Enter</span>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => {
                  setIssue(example);
                  void run(example);
                }}
                className="text-muted-foreground hover:bg-accent hover:text-foreground max-w-full truncate rounded-full border px-3 py-1 text-xs transition-colors"
              >
                {example}
              </button>
            ))}
          </div>
          {error ? <p className="text-destructive text-sm">{error}</p> : null}
        </CardContent>
      </Card>

      {result ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="secondary" className="gap-1">
              <Sparkles className="size-3" /> {result.aiTokensUsed} tokens
            </Badge>
            {result.symptomClasses.map((symptom) => (
              <Badge key={symptom} variant="outline">
                {symptom}
              </Badge>
            ))}
            <span className="text-muted-foreground">
              read {result.scopeModules.length} module{result.scopeModules.length === 1 ? "" : "s"}
              {result.keywords.length > 0 ? ` · matched on ${result.keywords.slice(0, 6).join(", ")}` : ""}
            </span>
          </div>

          {result.notes.length > 0 ? (
            <Card className="bg-muted/40">
              <CardContent className="space-y-1 py-4 text-sm">
                {result.notes.map((note) => (
                  <p key={note} className="text-muted-foreground">
                    {note}
                  </p>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {result.suspects.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center">
                <p className="font-medium">Nothing in the cache matches that symptom.</p>
                <p className="text-muted-foreground mx-auto max-w-prose pt-1 text-sm">
                  Either the module that causes it has not been synced yet, or the cause is runtime
                  state rather than the model. Check the Sync tab for modules the hub has not read.
                </p>
              </CardContent>
            </Card>
          ) : (
            result.suspects.map((suspect) => (
              <SuspectCard key={`${suspect.rank}-${suspect.title}`} suspect={suspect} onOpenElement={onOpenElement} />
            ))
          )}

          {result.entryPoints.length > 0 ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">Where to reproduce it</CardTitle>
                <CardDescription>Entry points that reach the ranked suspects</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {result.entryPoints.map((hop) => (
                  <button
                    key={`${hop.module}.${hop.element}`}
                    type="button"
                    onClick={() => onOpenElement(`${hop.module}.${hop.element}`)}
                    className="hover:bg-accent rounded-md border px-2.5 py-1.5 text-left text-sm"
                  >
                    <span className="font-medium">{hop.element}</span>
                    <span className="text-muted-foreground"> · {hop.module}</span>
                    <span className="text-muted-foreground block text-xs">{hop.kind}</span>
                  </button>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function SuspectCard({
  suspect,
  onOpenElement,
}: {
  suspect: Suspect;
  onOpenElement: (target: string) => void;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-baseline gap-2 text-base">
              <span className="text-muted-foreground font-mono text-sm">#{suspect.rank}</span>
              {suspect.title}
            </CardTitle>
            <CardDescription className="pt-1">
              <button
                type="button"
                className="hover:text-foreground underline-offset-4 hover:underline"
                onClick={() =>
                  onOpenElement(suspect.element ? `${suspect.module}.${suspect.element}` : suspect.module)
                }
              >
                {suspect.module}
                {suspect.element ? `.${suspect.element}` : ""}
                {suspect.node ? ` / ${suspect.node}` : ""}
                {suspect.line ? ` (line ${suspect.line})` : ""}
              </button>
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${SEVERITY_CLASS[suspect.severity]}`}
            >
              {suspect.severity}
            </span>
            <Badge variant="outline">{suspect.category}</Badge>
            <span className="text-muted-foreground font-mono text-sm">{suspect.confidence}%</span>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm">{suspect.why}</p>

        {suspect.snippet ? (
          <pre className="bg-muted/60 max-h-48 overflow-auto rounded-md p-3 font-mono text-xs leading-relaxed">
            {suspect.snippet}
          </pre>
        ) : null}

        {suspect.trace.length > 0 ? (
          <div>
            <p className="text-muted-foreground pb-1.5 text-xs font-medium uppercase tracking-wide">
              Path through the modules
            </p>
            <ol className="flex flex-wrap items-center gap-1.5 text-sm">
              {suspect.trace.map((hop, index) => (
                <li key={`${hop.module}.${hop.element}.${index}`} className="flex items-center gap-1.5">
                  {index > 0 ? <ArrowRight className="text-muted-foreground size-3.5" /> : null}
                  <button
                    type="button"
                    onClick={() => onOpenElement(`${hop.module}.${hop.element}`)}
                    className="hover:bg-accent rounded border px-2 py-0.5"
                    title={hop.detail ?? hop.kind}
                  >
                    <span className="text-muted-foreground">{hop.module}.</span>
                    {hop.element}
                    {hop.node ? <span className="text-muted-foreground"> / {hop.node}</span> : null}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        ) : null}

        <Separator />

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-muted-foreground pb-1.5 text-xs font-medium uppercase tracking-wide">
              Assumptions behind this
            </p>
            <ul className="list-disc space-y-1 pl-4 text-sm">
              {suspect.assumptions.map((assumption) => (
                <li key={assumption}>{assumption}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-muted-foreground pb-1.5 text-xs font-medium uppercase tracking-wide">
              How to confirm it
            </p>
            <ul className="list-decimal space-y-1 pl-4 text-sm">
              {suspect.verify.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  CATEGORIES,
  CATEGORY_LABEL,
  SEVERITIES,
  SEVERITY_CLASS,
  num,
  type Finding,
} from "./lib";
import { useHubData } from "./use-hub-data";

export interface FindingsFilter {
  severity?: string;
  category?: string;
  module?: string;
}

export function FindingsTab({
  filter,
  onFilterChange,
  onOpenElement,
}: {
  filter: FindingsFilter;
  onFilterChange: (filter: FindingsFilter) => void;
  onOpenElement: (target: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const url = useMemo(() => {
    const params = new URLSearchParams();
    if (filter.severity) params.set("severity", filter.severity);
    if (filter.category) params.set("category", filter.category);
    if (filter.module) params.set("module", filter.module);
    return `/api/hub/findings?${params}`;
  }, [filter.severity, filter.category, filter.module]);

  const { data, error } = useHubData<{ findings: Finding[] }>(url);
  const findings = data?.findings ?? null;

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle || !findings) return findings ?? [];
    return findings.filter((finding) =>
      [finding.title, finding.detail, finding.module, finding.element, finding.ruleId]
        .filter(Boolean)
        .some((field) => field!.toLowerCase().includes(needle)),
    );
  }, [findings, query]);

  const modules = useMemo(
    () => [...new Set((findings ?? []).map((finding) => finding.module))].sort(),
    [findings],
  );

  function toggle(key: keyof FindingsFilter, value: string) {
    onFilterChange({ ...filter, [key]: filter[key] === value ? undefined : value });
  }

  if (error) return <Card><CardContent className="text-destructive py-6 text-sm">{error}</CardContent></Card>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {SEVERITIES.map((severity) => (
          <Button
            key={severity}
            size="sm"
            variant={filter.severity === severity ? "default" : "outline"}
            onClick={() => toggle("severity", severity)}
          >
            {severity}
          </Button>
        ))}
        <span className="bg-border mx-1 h-6 w-px" />
        {CATEGORIES.map((category) => (
          <Button
            key={category}
            size="sm"
            variant={filter.category === category ? "default" : "outline"}
            onClick={() => toggle("category", category)}
          >
            {CATEGORY_LABEL[category]}
          </Button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter by rule, title, module…"
          className="max-w-xs"
        />
        {filter.module ? (
          <Button size="sm" variant="secondary" onClick={() => onFilterChange({ ...filter, module: undefined })}>
            module: {filter.module} ✕
          </Button>
        ) : (
          modules.slice(0, 8).map((module) => (
            <Button key={module} size="sm" variant="ghost" onClick={() => toggle("module", module)}>
              {module}
            </Button>
          ))
        )}
        <span className="text-muted-foreground ml-auto text-sm">
          {findings === null ? "loading…" : `${num(visible.length)} findings`}
        </span>
      </div>

      {findings === null ? (
        <Card>
          <CardContent className="text-muted-foreground flex items-center gap-2 py-10 text-sm">
            <Loader2 className="animate-spin size-4" /> Reading the local cache…
          </CardContent>
        </Card>
      ) : visible.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm">
            <p className="font-medium">No findings match this filter.</p>
            <p className="text-muted-foreground pt-1">Clear a filter, or widen the search box.</p>
          </CardContent>
        </Card>
      ) : (
        <ul className="divide-y rounded-lg border">
          {visible.map((finding) => {
            const isOpen = open === finding.id;
            return (
              <li key={finding.id}>
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : finding.id)}
                  className="hover:bg-accent/50 flex w-full items-start gap-3 px-4 py-3 text-left"
                >
                  <span
                    className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${SEVERITY_CLASS[finding.severity]}`}
                  >
                    {finding.severity}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-2">
                      <span className="font-medium">{finding.title}</span>
                      <span className="text-muted-foreground font-mono text-xs">{finding.ruleId}</span>
                    </span>
                    <span className="text-muted-foreground block truncate text-sm">
                      {finding.module}
                      {finding.element ? `.${finding.element}` : ""}
                      {finding.node ? ` / ${finding.node}` : ""}
                      {finding.line ? ` · line ${finding.line}` : ""}
                    </span>
                  </span>
                  <ChevronDown
                    className={`text-muted-foreground mt-1 size-4 shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`}
                  />
                </button>
                {isOpen ? (
                  <div className="space-y-3 px-4 pb-4 pl-[5.5rem] text-sm">
                    <p>{finding.detail}</p>
                    {finding.snippet ? (
                      <pre className="bg-muted/60 max-h-56 overflow-auto rounded-md p-3 font-mono text-xs leading-relaxed">
                        {finding.snippet}
                      </pre>
                    ) : null}
                    <p>
                      <span className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
                        Fix
                      </span>
                      <br />
                      {finding.remediation}
                    </p>
                    {finding.evidence?.length ? (
                      <ul className="text-muted-foreground list-disc space-y-0.5 pl-4 text-xs">
                        {finding.evidence.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{CATEGORY_LABEL[finding.category]}</Badge>
                      {finding.confidence ? <Badge variant="secondary">{finding.confidence}</Badge> : null}
                      {finding.element ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => onOpenElement(`${finding.module}.${finding.element}`)}
                        >
                          Open the flow
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

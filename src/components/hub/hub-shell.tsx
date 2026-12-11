"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getJson, num, type Overview } from "./lib";
import { useHubData } from "./use-hub-data";
import { OverviewTab } from "./overview-tab";
import { InvestigatorTab } from "./investigator-tab";
import { FindingsTab, type FindingsFilter } from "./findings-tab";
import { ArchitectureTab } from "./architecture-tab";
import { FlowsTab } from "./flows-tab";
import { DataTab } from "./data-tab";
import { SyncTab } from "./sync-tab";

interface SearchHit {
  kind: string;
  module: string;
  element?: string;
  node?: string;
  line?: number;
  title: string;
  excerpt?: string;
}

export function HubShell() {
  const [tab, setTab] = useState("investigate");
  const [findingsFilter, setFindingsFilter] = useState<FindingsFilter>({});
  const [flowTarget, setFlowTarget] = useState<string | null>(null);

  const { data: overview, error, reload } = useHubData<Overview>("/api/hub/overview");
  const refresh = useCallback(async () => reload(), [reload]);

  const openElement = useCallback((target: string) => {
    setFlowTarget(target);
    setTab("flows");
  }, []);

  const openFindings = useCallback((filter: FindingsFilter) => {
    setFindingsFilter(filter);
    setTab("findings");
  }, []);

  if (error) {
    return (
      <Card className="border-destructive/40">
        <CardContent className="py-6 text-sm">
          <p className="text-destructive font-medium">{error}</p>
          <p className="text-muted-foreground pt-1">
            Seed the demo portfolio with <code>npm run seed</code>, or import a module from the Sync
            tab.
          </p>
        </CardContent>
      </Card>
    );
  }

  // An empty cache has nothing for the other tabs to answer from, so the whole
  // hub says so once and offers the two ways out, rather than seven tabs each
  // reporting a missing portfolio.
  if (overview?.empty) {
    return (
      <div className="space-y-5">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">OML Trace Hub</h1>
          <p className="text-muted-foreground text-sm">
            The cache is empty — nothing read, nothing analysed, 0 AI tokens.
          </p>
        </header>
        <Card>
          <CardContent className="space-y-2 py-6 text-sm">
            <p className="font-medium">There is nothing in the cache.</p>
            <p className="text-muted-foreground">
              Every tab — overview, audit findings, architecture, flows and the data model — reads
              this one local cache, so they are all empty too. Import a module or application file
              below, sign in to an environment and sync it, or load the demo portfolio to look
              around.
            </p>
          </CardContent>
        </Card>
        <SyncTab onChanged={refresh} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">OML Trace Hub</h1>
          <p className="text-muted-foreground text-sm">
            {overview?.portfolio
              ? `${overview.portfolio.name} · ${num(overview.counts?.modules)} ${
                  overview.counts?.modules === 1 ? "module" : "modules"
                } read, ${num(overview.counts?.findings)} ${
                  overview.counts?.findings === 1 ? "finding" : "findings"
                }, 0 AI tokens`
              : "Reading the local cache…"}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="secondary">0 tokens per analysis</Badge>
          {overview?.portfolios && overview.portfolios.length > 1 ? (
            <Badge variant="outline">{overview.portfolios.length} portfolios cached</Badge>
          ) : null}
        </div>
      </header>

      <GlobalSearch onOpenElement={openElement} />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="investigate">Investigate an issue</TabsTrigger>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="findings">Audit findings</TabsTrigger>
          <TabsTrigger value="architecture">Architecture</TabsTrigger>
          <TabsTrigger value="flows">Flows</TabsTrigger>
          <TabsTrigger value="data">Data model</TabsTrigger>
          <TabsTrigger value="sync">Sync &amp; import</TabsTrigger>
        </TabsList>

        <TabsContent value="investigate" className="pt-4">
          <InvestigatorTab onOpenElement={openElement} />
        </TabsContent>
        <TabsContent value="overview" className="pt-4">
          {overview ? (
            <OverviewTab overview={overview} onRefresh={refresh} onJumpToFindings={openFindings} />
          ) : (
            <Loading />
          )}
        </TabsContent>
        <TabsContent value="findings" className="pt-4">
          <FindingsTab
            filter={findingsFilter}
            onFilterChange={setFindingsFilter}
            onOpenElement={openElement}
          />
        </TabsContent>
        <TabsContent value="architecture" className="pt-4">
          <ArchitectureTab
            onOpenModule={(module) => openElement(module)}
            onFilterFindings={(module) => openFindings({ module })}
          />
        </TabsContent>
        <TabsContent value="flows" className="pt-4">
          <FlowsTab target={flowTarget} onTargetChange={setFlowTarget} />
        </TabsContent>
        <TabsContent value="data" className="pt-4">
          <DataTab onOpenElement={openElement} />
        </TabsContent>
        <TabsContent value="sync" className="pt-4">
          <SyncTab onChanged={refresh} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Loading() {
  return (
    <Card>
      <CardContent className="text-muted-foreground flex items-center gap-2 py-10 text-sm">
        <Loader2 className="size-4 animate-spin" /> Reading the local cache…
      </CardContent>
    </Card>
  );
}

function GlobalSearch({ onOpenElement }: { onOpenElement: (target: string) => void }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    const timer = setTimeout(() => {
      if (trimmed.length < 2) {
        setHits([]);
        return;
      }
      getJson<{ hits: SearchHit[] }>(`/api/hub/search?q=${encodeURIComponent(trimmed)}&limit=12`)
        .then((data) => {
          setHits(data.hits);
          setOpen(true);
        })
        .catch(() => setHits([]));
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <div className="relative">
      <Search className="text-muted-foreground pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2" />
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Search every flow, SQL query, JavaScript file, entity and CSS rule in the cache…"
        className="pl-9"
      />
      {open && hits.length > 0 ? (
        <ul className="bg-popover absolute z-20 mt-1 max-h-80 w-full overflow-y-auto rounded-lg border p-1 shadow-md">
          {hits.map((hit, index) => (
            <li key={`${hit.module}-${hit.element ?? ""}-${hit.node ?? ""}-${index}`}>
              <button
                type="button"
                onMouseDown={() => {
                  if (hit.element) onOpenElement(`${hit.module}.${hit.element}`);
                  setOpen(false);
                }}
                className="hover:bg-accent block w-full rounded-md px-2 py-1.5 text-left"
              >
                <span className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate font-medium">{hit.title}</span>
                  <span className="text-muted-foreground shrink-0 font-mono text-xs">{hit.kind}</span>
                </span>
                {hit.excerpt ? (
                  <span className="text-muted-foreground block truncate text-xs">{hit.excerpt}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

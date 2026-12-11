"use client";

import { useEffect, useRef, useState } from "react";
import {
  Database,
  ExternalLink,
  KeyRound,
  Loader2,
  Plug,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postForm, postJson, num } from "./lib";
import { useHubData } from "./use-hub-data";
import { MODULE_KIND_LABEL } from "@/lib/trace-hub/parsers/platform-detect";
import type { ModuleKind } from "@/lib/trace-hub/types";

interface CredentialHelp {
  summary: string;
  steps: string[];
  url?: string;
}

interface SignInHelp {
  summary: string;
  steps: string[];
}

interface SignInState {
  signedIn: boolean;
  host?: string;
  signedInAt?: string;
  expiresAt?: number;
  renewable: boolean;
  pending?: { authorizeUrl: string; startedAt: string; redirectUri: string };
  store: string;
}

interface Connector {
  kind: string;
  label: string;
  depth: string;
  requiredSecrets: { env: string; description: string }[];
  credentialHelp?: CredentialHelp;
  signIn?: SignInHelp;
}

interface SecretStatus {
  env: string;
  description: string;
  source: "environment" | "stored" | "missing";
}

interface Profile {
  id: string;
  kind: string;
  label: string;
  host?: string;
  environment?: string;
  mcpUrl?: string;
  lastSyncAt?: string;
  lastSyncModules?: number;
  connector: {
    label: string;
    depth: string;
    credentialHelp?: CredentialHelp;
    signIn?: SignInHelp;
  };
  secrets: SecretStatus[];
  missingSecrets: { env: string; description: string }[];
  signInState?: SignInState;
}

/** What the person says these files are, when the file itself cannot prove it. */
type DeclaredPlatform = "auto" | "ODC" | "O11";

/** One thing an environment holds, before any of it is read. */
interface AssetRow {
  key: string;
  name: string;
  platform: string;
  kind?: string;
  description?: string;
}

interface EnvironmentOption {
  key: string;
  name: string;
  portfolio?: string;
  isDefault?: boolean;
}

interface AssetCatalog {
  listable: boolean;
  assets: AssetRow[];
  notes?: string[];
  warnings?: string[];
  hint?: string;
  /** Whether choosing an environment changes what this connector reads. */
  scoped?: boolean;
  environments?: EnvironmentOption[];
  current?: string;
}

/** What a person chose to read, from where, and whether to follow references. */
/** What a tenant's MCP catalog offers, and what the hub matched it to. */
interface TenantCatalog {
  host: string;
  tools: { name: string; description?: string; parameters: string[]; usedFor?: string }[];
  matched: Record<string, string>;
  missing: string[];
}

interface SyncScope {
  include: string[];
  withDependencies: boolean;
  environment?: string;
}

/** How an environment reads in a list: "Development (Finance)". */
function environmentLabel(option: EnvironmentOption): string {
  return option.portfolio ? `${option.name} (${option.portfolio})` : option.name;
}

const SOURCE_LABEL: Record<SecretStatus["source"], string> = {
  environment: "from the environment",
  stored: "stored on this machine",
  missing: "not set yet",
};

export function SyncTab({ onChanged }: { onChanged: () => Promise<void> }) {
  const [version, setVersion] = useState(0);
  const connections = useHubData<{
    connectors: Connector[];
    profiles: Profile[];
    credentialStore: string;
  }>(`/api/hub/connections?v=${version}`);
  const connectors = connections.data?.connectors ?? [];
  const profiles = connections.data?.profiles ?? [];
  const [kind, setKind] = useState("odc-mcp");
  const [host, setHost] = useState("");
  const [label, setLabel] = useState("");
  const [newSecrets, setNewSecrets] = useState<Record<string, string>>({});
  const [declared, setDeclared] = useState<DeclaredPlatform>("auto");
  const [declaredEnv, setDeclaredEnv] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const modules = useHubData<{
    modules: {
      name: string;
      platform: string;
      kind: ModuleKind;
      sourceKind: string;
      sourcePath?: string;
      sizeBytes?: number;
      counts: { gaps: number; screens: number; actions: number; entities: number };
    }[];
    importedSources: string[];
    portfolio?: { id: string; name: string; stage?: string };
  }>(`/api/hub/modules?v=${version}`);
  const imported = (modules.data?.modules ?? []).filter((mod) =>
    (modules.data?.importedSources ?? []).includes(mod.sourceKind),
  );
  const cached = modules.data?.modules.length ?? 0;
  const portfolioName = modules.data?.portfolio?.name;
  const portfolioStage = modules.data?.portfolio?.stage;

  const selected = connectors.find((connector) => connector.kind === kind);

  async function reload() {
    setVersion((value) => value + 1);
  }

  async function act<T>(id: string, run: () => Promise<T>): Promise<T | undefined> {
    setBusy(id);
    setError(null);
    try {
      return await run();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return undefined;
    } finally {
      setBusy(null);
    }
  }

  async function addConnection() {
    await act("add", async () => {
      await postJson("/api/hub/connections", {
        kind,
        host: host.trim() || undefined,
        label: label.trim() || host.trim() || kind,
        secrets: newSecrets,
      });
      setHost("");
      setLabel("");
      setNewSecrets({});
      await reload();
    });
  }

  async function sync(profile: Profile, scope: SyncScope) {
    const result = await act(profile.id, () =>
      postJson<{
        progress?: string[];
        warnings?: string[];
        modules?: unknown[];
        findings?: number;
        portfolio?: { stage?: string };
      }>("/api/hub/sync", {
        id: profile.id,
        include: scope.include.length > 0 ? scope.include : undefined,
        withDependencies: scope.withDependencies,
        environment: scope.environment,
      }),
    );
    if (result) {
      const from = result.portfolio?.stage ? ` from ${result.portfolio.stage}` : "";
      setLog([
        scope.include.length > 0
          ? `Synced ${scope.include.join(", ")}${
              scope.withDependencies
                ? ` and what ${scope.include.length === 1 ? "it references" : "they reference"}`
                : " only"
            }${from}.`
          : `Synced everything this connection lists${from}.`,
        ...(result.progress ?? []),
        ...(result.warnings ?? []),
        `${result.findings ?? 0} findings after sync.`,
      ]);
      await reload();
      await onChanged();
    }
  }

  async function removeImported(names: string[], all = false) {
    const query = all
      ? "imported=1"
      : names.map((name) => `name=${encodeURIComponent(name)}`).join("&");
    const result = await act(`remove-${all ? "all" : names.join(",")}`, async () => {
      const response = await fetch(`/api/hub/modules?${query}`, { method: "DELETE" });
      const body = (await response.json()) as {
        error?: string;
        removed?: string[];
        findingsRemoved?: number;
        portfolioRemoved?: boolean;
        findings?: number;
      };
      if (!response.ok) throw new Error(body.error ?? "The removal failed.");
      return body;
    });
    if (result) {
      setLog([
        `Removed ${result.removed?.join(", ") ?? "nothing"} and everything read from them, ` +
          `including ${result.findingsRemoved ?? 0} finding(s).`,
        result.portfolioRemoved
          ? "That emptied the portfolio, so it is gone from the cache too."
          : `${result.findings ?? 0} findings after the re-audit.`,
      ]);
      await reload();
      await onChanged();
    }
  }

  async function clearEverything() {
    const result = await act("clear", async () => {
      const response = await fetch("/api/hub/reset", { method: "DELETE" });
      const body = (await response.json()) as {
        error?: string;
        cleared?: { portfolios: number; modules: number; findings: number; searchRows: number };
      };
      if (!response.ok) throw new Error(body.error ?? "Clearing the cache failed.");
      return body;
    });
    if (result) {
      const cleared = result.cleared;
      setLog([
        `Cleared ${cleared?.portfolios ?? 0} portfolio(s): ${cleared?.modules ?? 0} modules, ` +
          `${cleared?.findings ?? 0} findings and ${cleared?.searchRows ?? 0} search rows are gone.`,
        "Every tab is empty now, and the demo portfolio will not come back on its own.",
      ]);
      setConfirmClear(false);
      await reload();
      await onChanged();
    }
  }

  async function loadDemo() {
    const result = await act("demo", () =>
      postJson<{ modules: number; findings: number }>("/api/hub/reset", {}),
    );
    if (result) {
      setLog([`Loaded the demo portfolio: ${result.modules} modules, ${result.findings} findings.`]);
      await reload();
      await onChanged();
    }
  }

  async function upload(files: FileList) {
    const form = new FormData();
    for (const file of files) form.append("files", file);
    if (declared !== "auto") form.append("platform", declared);
    if (declaredEnv.trim().length > 0) form.append("environment", declaredEnv.trim());
    const result = await act("upload", () =>
      postForm<{
        notes: string[];
        modules: number;
        findings: number;
        rejected?: { module: string; platform: string; reason: string }[];
      }>("/api/hub/upload", form),
    );
    if (result) {
      setLog([
        ...result.notes,
        result.modules > 0
          ? `Cache now holds ${result.modules} module(s) and ${result.findings} findings.`
          : "Nothing was added to the cache.",
      ]);
      await reload();
      await onChanged();
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium">Import files</CardTitle>
          <CardDescription>
            Works entirely offline: a module export (<code>.oml</code>), an application package (
            <code>.oap</code>, <code>.osp</code>, <code>.zip</code>), generated source, model XML, or a
            hub snapshot. Files are parsed in memory and only the extracted model is cached.
            <br />
            Only <strong>ODC assets</strong> are imported — an app (web or mobile), an agentic app, a
            library or a mobile library. An OutSystems 11 module is refused, because its{" "}
            <code>.oml</code> is encrypted: read it through Service Studio&apos;s MCP server instead,
            which gives the screens, flows and queries the file cannot. Where the file proves neither
            platform, set <em>These files are</em> below and your word settles it.
            <br />
            If nothing readable comes out, the container is probed and the result appears under{" "}
            <em>What happened</em>: either the stream the model sits in, or the measurement that says
            it is encrypted.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <input
            ref={fileInput}
            type="file"
            multiple
            className="hidden"
            onChange={(event) => {
              if (event.target.files?.length) void upload(event.target.files);
              event.target.value = "";
            }}
          />
          <div
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (event.dataTransfer.files.length) void upload(event.dataTransfer.files);
            }}
            className="hover:bg-accent/40 flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center transition-colors"
          >
            <Upload className="text-muted-foreground size-5" />
            <p className="text-sm font-medium">Drop module or application files here</p>
            <p className="text-muted-foreground text-sm">
              An encrypted <code>.oml</code> is read as far as the format allows, and whatever cannot be
              read is reported as a gap rather than guessed.
            </p>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => fileInput.current?.click()}
              disabled={busy === "upload"}
            >
              {busy === "upload" ? <Loader2 className="animate-spin" /> : <Upload />}
              Choose files
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="declared-platform" className="shrink-0">
              These files are
            </Label>
            <select
              id="declared-platform"
              value={declared}
              onChange={(event) => setDeclared(event.target.value as DeclaredPlatform)}
              className="border-input bg-background h-9 rounded-md border px-3 text-sm"
            >
              <option value="auto">whatever the file proves it is</option>
              <option value="ODC">ODC assets — take my word for it</option>
              <option value="O11">OutSystems 11 modules — import as shells</option>
            </select>
            <Label htmlFor="declared-environment" className="shrink-0">
              exported from
            </Label>
            <Input
              id="declared-environment"
              value={declaredEnv}
              onChange={(event) => setDeclaredEnv(event.target.value)}
              placeholder="Development, QA, Production…"
              className="h-9 max-w-[16rem] text-sm"
              list="common-environments"
            />
            <datalist id="common-environments">
              <option value="Development" />
              <option value="Test" />
              <option value="QA" />
              <option value="Acceptance" />
              <option value="Production" />
            </datalist>
          </div>
          <p className="text-muted-foreground text-sm">
            {declared === "auto"
              ? "Only a marker one platform has and the other cannot settles it. An encrypted .oml often carries none, and then the file is refused as unprovable — which is not the same as calling it OutSystems 11."
              : declared === "ODC"
                ? "Your word settles it: the file is imported as an ODC asset, and its kind is read from its markers and name. An encrypted .oml still lands as a shell, so sync the tenant for a real inventory."
                : "Imported as OutSystems 11 shells with their gaps recorded, so the audit never claims to have read logic it could not see."}
            {declaredEnv.trim().length > 0
              ? ` These modules will be recorded as coming from ${declaredEnv.trim()}, on your word: an .oml does not name the environment it was exported from.`
              : " Naming the environment is optional, and nothing in the file can supply it."}
          </p>
        </CardContent>
      </Card>

      {imported.length > 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="text-sm font-medium">Imported from files</CardTitle>
                <CardDescription>
                  Removing one takes its screens, actions, entities, code, search rows and findings
                  out of the cache with it, and the audit is re-run on what is left. The file itself
                  was never stored, so nothing else of it remains.
                </CardDescription>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void removeImported([], true)}
                disabled={busy === "remove-all"}
              >
                {busy === "remove-all" ? <Loader2 className="animate-spin" /> : <Trash2 />}
                Remove all {imported.length}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {imported.map((mod) => (
              <div
                key={mod.name}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    {mod.name}
                    <Badge variant="outline">
                      {mod.platform} {MODULE_KIND_LABEL[mod.kind] ?? mod.kind}
                    </Badge>
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {mod.sourcePath ?? mod.sourceKind}
                    {mod.sizeBytes ? ` · ${(mod.sizeBytes / 1024).toFixed(0)} KB` : ""} ·{" "}
                    {mod.counts.screens} screens · {mod.counts.actions} actions ·{" "}
                    {mod.counts.entities} entities
                    {mod.counts.gaps > 0 ? ` · ${mod.counts.gaps} gap(s)` : ""}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void removeImported([mod.name])}
                  disabled={busy === `remove-${mod.name}`}
                >
                  {busy === `remove-${mod.name}` ? <Loader2 className="animate-spin" /> : <Trash2 />}
                  Remove
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium">Connect an environment once</CardTitle>
          <CardDescription>
            Type the credential once and the hub keeps it for later syncs, owner-only and outside the
            repository, in <code>{connections.data?.credentialStore ?? ".oml-hub/credentials.json"}</code>{" "}
            on the machine running this hub. An environment variable of the same name always wins, so
            where the hub runs in a Cloud Agent, adding the same names under Cloud Agents &gt; Secrets
            keeps the value out of any file.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="kind">Connector</Label>
              <select
                id="kind"
                value={kind}
                onChange={(event) => {
                  setKind(event.target.value);
                  setNewSecrets({});
                }}
                className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
              >
                {connectors.map((connector) => (
                  <option key={connector.kind} value={connector.kind}>
                    {connector.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="host">
                {kind === "o11-service-studio"
                  ? "MCP address"
                  : kind === "odc-studio"
                    ? "Folder (optional)"
                    : "Host"}
              </Label>
              <Input
                id="host"
                value={host}
                onChange={(event) => setHost(event.target.value)}
                placeholder={
                  kind === "o11-service-studio"
                    ? "127.0.0.1:41820"
                    : kind === "odc-studio"
                      ? "leave empty for ODC Studio's own folder"
                      : kind.startsWith("odc")
                        ? "mytenant.outsystems.dev"
                        : "lifetime.mycompany.com"
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="label">Label</Label>
              <Input
                id="label"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                placeholder="ODC development"
              />
            </div>
            <Button onClick={() => void addConnection()} disabled={busy === "add"}>
              {busy === "add" ? <Loader2 className="animate-spin" /> : <Plug />}
              Add
            </Button>
          </div>

          <p className="text-muted-foreground text-sm">{selected?.depth}</p>

          {selected && selected.requiredSecrets.length > 0 ? (
            <div className="bg-muted/40 space-y-3 rounded-lg border p-3">
              <div className="flex items-start gap-2">
                <KeyRound className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                <p className="text-muted-foreground text-sm">
                  {selected.credentialHelp?.summary ??
                    "This connector needs a credential before its first sync."}
                </p>
              </div>
              {selected.credentialHelp?.steps.length ? (
                <ol className="text-muted-foreground ml-6 list-decimal space-y-1 text-sm">
                  {selected.credentialHelp.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                {selected.requiredSecrets.map((secret) => (
                  <div key={secret.env} className="space-y-1.5">
                    <Label htmlFor={`new-${secret.env}`}>{secret.env}</Label>
                    <Input
                      id={`new-${secret.env}`}
                      type="password"
                      autoComplete="off"
                      value={newSecrets[secret.env] ?? ""}
                      onChange={(event) =>
                        setNewSecrets((current) => ({
                          ...current,
                          [secret.env]: event.target.value,
                        }))
                      }
                      placeholder={secret.description}
                    />
                  </div>
                ))}
              </div>
            </div>
          ) : selected?.signIn ? (
            <div className="space-y-2 rounded-lg border border-emerald-600/30 bg-emerald-500/5 p-3">
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <p className="text-sm">
                  <span className="font-medium">No key or secret.</span>{" "}
                  <span className="text-muted-foreground">{selected.signIn.summary}</span>
                </p>
              </div>
              <ol className="text-muted-foreground ml-6 list-decimal space-y-1 text-sm">
                {selected.signIn.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
          ) : selected?.credentialHelp ? (
            <div className="bg-muted/40 flex items-start gap-2 rounded-lg border p-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="space-y-1 text-sm">
                <p className="text-muted-foreground">{selected.credentialHelp.summary}</p>
                <ol className="text-muted-foreground ml-4 list-decimal space-y-1">
                  {selected.credentialHelp.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>
            </div>
          ) : null}

          <div className="space-y-2">
            {profiles.length === 0 ? (
              <p className="text-muted-foreground text-sm">No connections yet.</p>
            ) : (
              profiles.map((profile) => (
                <ConnectionRow
                  key={profile.id}
                  profile={profile}
                  busy={busy}
                  onSync={(scope) => void sync(profile, scope)}
                  onSaved={() => void reload()}
                  act={act}
                />
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {error ?? connections.error ? (
        <Card className="border-destructive/40">
          <CardContent className="py-4 text-sm">
            <p className="text-destructive">{error ?? connections.error}</p>
          </CardContent>
        </Card>
      ) : null}

      <Card className={cached > 0 ? "border-destructive/30" : undefined}>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium">Clear the cache</CardTitle>
          <CardDescription>
            Removing an imported module takes that module out, and leaves everything else that was
            cached — the demo portfolio, an earlier sync — which is why the overview, findings,
            architecture, flows and data model still have something to show. This empties the lot:
            every portfolio, every module, finding, flow, entity, code fragment and search row.
            Nothing is kept, and the demo portfolio does not come back on its own.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-muted-foreground text-sm">
            {cached > 0
              ? `The cache holds ${cached} module${cached === 1 ? "" : "s"} right now${
                  portfolioName ? ` in ${portfolioName}` : ""
                }${portfolioStage ? `, from ${portfolioStage}` : ""}.`
              : "The cache is empty. Import a file, sync a connection, or load the demo portfolio for a look around."}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {cached > 0 ? (
              confirmClear ? (
                <>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => void clearEverything()}
                    disabled={busy === "clear"}
                  >
                    {busy === "clear" ? <Loader2 className="animate-spin" /> : <Trash2 />}
                    Yes, clear everything
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmClear(false)}>
                    Keep it
                  </Button>
                  <span className="text-muted-foreground text-xs">
                    Only the cache goes. Your files were never stored, and your connections and
                    sign-ins are kept.
                  </span>
                </>
              ) : (
                <Button size="sm" variant="outline" onClick={() => setConfirmClear(true)}>
                  <Trash2 />
                  Clear everything
                </Button>
              )
            ) : (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void loadDemo()}
                disabled={busy === "demo"}
              >
                {busy === "demo" ? <Loader2 className="animate-spin" /> : <Database />}
                Load the demo portfolio
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {log.length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">What happened</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="text-muted-foreground space-y-1 font-mono text-xs">
              {log.map((line, index) => (
                // The probe indents its detail lines, and HTML would eat that.
                <li key={`${index}-${line}`} className={line.startsWith("  ") ? "pl-4" : undefined}>
                  {line.trimStart()}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

/**
 * Picks what a sync reads.
 *
 * The environment is listed first — names, kinds and keys only, nothing of the
 * contents — and nothing is read until something is chosen. "What they
 * reference" is on by default because an app read without its libraries shows
 * every real reference as unresolved, which looks like a finding and is not one.
 */
function ScopePicker({
  profile,
  busy,
  onSync,
  onCancel,
  act,
}: {
  profile: Profile;
  busy: string | null;
  onSync: (scope: SyncScope) => void;
  onCancel: () => void;
  act: <T>(id: string, run: () => Promise<T>) => Promise<T | undefined>;
}) {
  const [catalog, setCatalog] = useState<AssetCatalog | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const [catalogInfo, setCatalogInfo] = useState<TenantCatalog | undefined>();
  const [typed, setTyped] = useState("");
  const [withDependencies, setWithDependencies] = useState(true);
  const [listed, setListed] = useState(false);
  const [environment, setEnvironment] = useState(profile.environment ?? "");

  useEffect(() => {
    let live = true;
    void act(`${profile.id}-assets`, async () => {
      const answer = await postJson<AssetCatalog>("/api/hub/sync/assets", {
        id: profile.id,
        environment: environment || undefined,
      });
      if (live) {
        setCatalog(answer);
        setListed(true);
        // Nothing chosen yet, so the environment the connection would have used
        // is the one to show rather than an empty box.
        if (!environment) {
          const fallback =
            answer.environments?.find((option) => option.isDefault) ?? answer.environments?.[0];
          if (fallback) setEnvironment(fallback.name);
        }
      }
      return answer;
    }).then(() => {
      if (live) setListed(true);
    });
    return () => {
      live = false;
    };
    // Re-lists when the environment changes, because a different environment
    // holds different assets wherever that choice means anything.
  }, [profile.id, act, environment]);

  const assets = catalog?.assets ?? [];
  const visible = assets.filter((asset) =>
    filter.trim().length === 0
      ? true
      : `${asset.name} ${asset.kind ?? ""} ${asset.description ?? ""}`
          .toLowerCase()
          .includes(filter.trim().toLowerCase()),
  );
  const typedNames = typed
    .split(/[\n,]/)
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
  const include = catalog?.listable === false ? typedNames : chosen;

  function toggle(name: string) {
    setChosen((current) =>
      current.includes(name) ? current.filter((n) => n !== name) : [...current, name],
    );
  }

  const loading = busy === `${profile.id}-assets` || (!listed && !catalog);

  return (
    <div className="bg-muted/40 space-y-3 rounded-md border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium">What should this sync read?</p>
          <p className="text-muted-foreground text-xs">
            {loading
              ? "Listing the environment. Only names and kinds are read at this point."
              : catalog?.listable === false
                ? "This connection has no listing, so name the modules you want."
                : `${assets.length} asset(s) available. Nothing is read until you choose.`}
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>

      {(catalog?.environments?.length ?? 0) > 0 ? (
        <div className="space-y-1.5">
          <Label htmlFor={`env-${profile.id}`} className="text-xs">
            {catalog?.scoped ? "Read from" : "Environments on this connection"}
          </Label>
          <select
            id={`env-${profile.id}`}
            value={environment}
            disabled={!catalog?.scoped}
            onChange={(event) => {
              setEnvironment(event.target.value);
              setChosen([]);
            }}
            className="border-input bg-background h-8 w-full max-w-sm rounded-md border px-2 text-xs disabled:opacity-70"
          >
            {catalog?.environments?.map((option) => (
              <option key={option.key} value={option.name}>
                {environmentLabel(option)}
              </option>
            ))}
          </select>
          <p className="text-muted-foreground text-xs">
            {catalog?.scoped
              ? "Each environment holds its own revisions, so this is what the sync reads and what the cache records."
              : profile.kind === "o11-service-studio"
                ? "Service Studio reads the module open in front of you, which is whatever you have been editing — not a deployment. Choosing here would narrow nothing, so the hub does not pretend it does."
                : "This tenant's indexes describe the model, not one deployment, so the same elements come back whichever environment you have in mind. Choosing here would narrow nothing, so the hub does not pretend it does."}
          </p>
        </div>
      ) : null}

      {loading ? (
        <p className="text-muted-foreground flex items-center gap-2 text-xs">
          <Loader2 className="size-3.5 animate-spin" /> asking {profile.host ?? profile.mcpUrl}…
        </p>
      ) : catalog?.listable === false ? (
        <div className="space-y-2">
          <Label htmlFor={`names-${profile.id}`} className="text-xs">
            Module names, one per line
          </Label>
          <textarea
            id={`names-${profile.id}`}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            rows={4}
            className="border-input bg-background w-full rounded-md border px-3 py-2 font-mono text-xs"
            placeholder={"Claims_CS\nClaims_BL"}
          />
          <p className="text-muted-foreground text-xs">{catalog?.hint}</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="Filter by name or kind"
              className="h-8 max-w-xs text-xs"
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => setChosen(visible.map((asset) => asset.name))}
            >
              Select {filter.trim().length > 0 ? "these" : "all"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setChosen([])}>
              Clear
            </Button>
          </div>

          <ul className="max-h-64 space-y-1 overflow-auto pr-1">
            {visible.map((asset) => (
              <li key={asset.key}>
                <label className="hover:bg-muted/60 flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={chosen.includes(asset.name)}
                    onChange={() => toggle(asset.name)}
                  />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 text-sm">
                      {asset.name}
                      {asset.kind ? (
                        <Badge variant="outline" className="text-[10px]">
                          {asset.kind}
                        </Badge>
                      ) : null}
                    </span>
                    {asset.description ? (
                      <span className="text-muted-foreground block truncate text-xs">
                        {asset.description}
                      </span>
                    ) : null}
                  </span>
                </label>
              </li>
            ))}
            {visible.length === 0 ? (
              <li className="text-muted-foreground px-2 py-1.5 text-xs">
                Nothing matches {filter}.
              </li>
            ) : null}
          </ul>
        </>
      )}

      {catalog?.warnings?.length ? (
        <ul className="text-muted-foreground space-y-1 text-xs">
          {catalog.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}

      <label className="flex items-start gap-2 text-xs">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={withDependencies}
          onChange={(event) => setWithDependencies(event.target.checked)}
        />
        <span>
          <span className="text-foreground font-medium">Also read what they reference</span>
          <span className="text-muted-foreground block">
            Follows each chosen asset&apos;s references outward, up to three rounds, so the libraries
            it consumes come in too. Without them, every real reference shows as unresolved.
          </span>
        </span>
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={include.length === 0 || busy === profile.id}
          onClick={() =>
            onSync({
              include,
              withDependencies,
              environment: catalog?.scoped ? environment || undefined : undefined,
            })
          }
        >
          {busy === profile.id ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          Sync {include.length > 0 ? `${include.length} selected` : "selection"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy === profile.id}
          onClick={() =>
            onSync({
              include: [],
              withDependencies: false,
              environment: catalog?.scoped ? environment || undefined : undefined,
            })
          }
          title="Read every asset this connection lists"
        >
          Sync everything
        </Button>
        {profile.kind === "odc-mcp" || profile.kind === "o11-service-studio" ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy === `${profile.id}-catalog`}
            onClick={() => {
              if (catalogInfo) return setCatalogInfo(undefined);
              void act(`${profile.id}-catalog`, async () => {
                const answer = await postJson<TenantCatalog>("/api/hub/connections/catalog", {
                  id: profile.id,
                });
                setCatalogInfo(answer);
                return answer;
              });
            }}
            title={
              profile.kind === "odc-mcp"
                ? "Which of this tenant's lookups the hub matched, and which it found none for"
                : "Which reads this Service Studio version offers, and what it has open"
            }
          >
            {catalogInfo
              ? "Hide what this connection offers"
              : profile.kind === "odc-mcp"
                ? "What does this tenant offer?"
                : "What does this Studio offer?"}
          </Button>
        ) : null}
      </div>

      {catalogInfo ? (
        <div className="bg-background space-y-2 rounded-md border p-3 text-xs">
          <p className="text-muted-foreground">
            {profile.kind === "odc-mcp"
              ? "A module comes back thin when this tenant names its lookups differently from the ones the hub asked for. This is what it offers, and what the hub matched each part to."
              : "Which reads exist depends on the Service Studio version, and the hub calls only the ones it finds. These are the modules it has open, and the reads this build offers."}
          </p>
          <ul className="space-y-1">
            {Object.entries(catalogInfo.matched).map(([what, tool]) => (
              <li key={what} className="flex gap-2">
                <span className="w-20 shrink-0 font-medium">{what}</span>
                {profile.kind === "odc-mcp" ? (
                  <code className="text-muted-foreground">{tool}</code>
                ) : (
                  <span className="text-muted-foreground">{tool}</span>
                )}
              </li>
            ))}
            {catalogInfo.missing.map((what) => (
              <li key={what} className="flex gap-2">
                <span className="w-20 shrink-0 font-medium">{what}</span>
                <span className="text-destructive">
                  nothing in this catalog — left empty rather than guessed
                </span>
              </li>
            ))}
          </ul>
          <details>
            <summary className="cursor-pointer">
              The whole catalog ({catalogInfo.tools.length} tools)
            </summary>
            <ul className="mt-2 space-y-1">
              {catalogInfo.tools.map((tool) => (
                <li key={tool.name}>
                  <code>{tool.name}</code>
                  {tool.parameters.length > 0 ? (
                    <span className="text-muted-foreground"> takes {tool.parameters.join(", ")}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </details>
        </div>
      ) : null}
    </div>
  );
}

function ConnectionRow({
  profile,
  busy,
  onSync,
  onSaved,
  act,
}: {
  profile: Profile;
  busy: string | null;
  onSync: (scope: SyncScope) => void;
  onSaved: () => void;
  act: <T>(id: string, run: () => Promise<T>) => Promise<T | undefined>;
}) {
  const [scopeOpen, setScopeOpen] = useState(false);
  const signInHelp = profile.connector.signIn;
  const signedIn = profile.signInState?.signedIn ?? false;
  const needsCredentials = signInHelp ? !signedIn : profile.missingSecrets.length > 0;
  const [open, setOpen] = useState(needsCredentials);
  const [values, setValues] = useState<Record<string, string>>({});
  const [authorizeUrl, setAuthorizeUrl] = useState(profile.signInState?.pending?.authorizeUrl ?? "");
  const [callback, setCallback] = useState("");
  const help = profile.connector.credentialHelp;
  const stored = profile.secrets.filter((secret) => secret.source === "stored");

  async function beginSignIn() {
    const started = await act(`${profile.id}-signin`, () =>
      postJson<{ authorizeUrl: string; redirectUri: string; pasteBack: boolean }>(
        "/api/hub/oauth/start",
        { profileId: profile.id, port: window.location.port || undefined },
      ),
    );
    if (started) {
      setAuthorizeUrl(started.authorizeUrl);
      // The tenant's login page has to open in the person's own browser; a
      // blocked popup is why the link stays on screen as well.
      window.open(started.authorizeUrl, "_blank", "noopener,noreferrer");
    }
  }

  async function finishSignIn() {
    const done = await act(`${profile.id}-signin`, () =>
      postJson<{ host: string }>("/api/hub/oauth", { profileId: profile.id, callback }),
    );
    if (done) {
      setCallback("");
      setAuthorizeUrl("");
      onSaved();
    }
  }

  async function save() {
    await act(`${profile.id}-secrets`, async () => {
      await postJson("/api/hub/connections", {
        id: profile.id,
        kind: profile.kind,
        label: profile.label,
        host: profile.host,
        environment: profile.environment,
        mcpUrl: profile.mcpUrl,
        secrets: values,
      });
      setValues({});
      onSaved();
    });
  }

  return (
    <div className="space-y-3 rounded-lg border px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-medium">
            {profile.label}
            <Badge variant="outline">{profile.connector.label}</Badge>
          </p>
          <p className="text-muted-foreground text-xs">
            {profile.host ?? profile.mcpUrl ?? "local"}
            {profile.lastSyncAt
              ? ` · last synced ${new Date(profile.lastSyncAt).toLocaleString()} (${num(profile.lastSyncModules)} modules)`
              : " · never synced"}
          </p>
          {signInHelp ? (
            signedIn ? (
              <p className="text-xs text-emerald-600 dark:text-emerald-400">
                signed in to {profile.signInState?.host}
                {profile.signInState?.signedInAt
                  ? ` on ${new Date(profile.signInState.signedInAt).toLocaleString()}`
                  : ""}
                {profile.signInState?.renewable ? " · renews itself" : ""}
              </p>
            ) : (
              <p className="text-muted-foreground text-xs">
                not signed in yet · no key or secret needed
              </p>
            )
          ) : profile.secrets.length > 0 ? (
            <p className="text-muted-foreground text-xs">
              {profile.secrets
                .map((secret) => `${secret.env} ${SOURCE_LABEL[secret.source]}`)
                .join(" · ")}
            </p>
          ) : (
            <p className="text-xs text-emerald-600 dark:text-emerald-400">needs no credential</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {signInHelp ? (
            <Button
              size="sm"
              variant={signedIn ? "outline" : "default"}
              onClick={() => setOpen((value) => !value)}
            >
              <ShieldCheck />
              {signedIn ? "Sign-in" : "Sign in with OutSystems"}
            </Button>
          ) : profile.secrets.length > 0 ? (
            <Button size="sm" variant="outline" onClick={() => setOpen((value) => !value)}>
              <KeyRound />
              {needsCredentials ? "Enter credentials" : "Credentials"}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant={needsCredentials ? "ghost" : "secondary"}
            onClick={() => setScopeOpen((value) => !value)}
            disabled={busy === profile.id || needsCredentials}
            title={
              needsCredentials
                ? signInHelp
                  ? "Sign in to this tenant first"
                  : "Enter this connection's credentials first"
                : "Choose what to read from this environment"
            }
          >
            {busy === profile.id ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Sync
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void act(profile.id, async () => {
                await fetch(`/api/hub/connections?id=${encodeURIComponent(profile.id)}`, {
                  method: "DELETE",
                });
                onSaved();
              })
            }
          >
            <Trash2 />
          </Button>
        </div>
      </div>

      {scopeOpen && !needsCredentials ? (
        <ScopePicker
          profile={profile}
          busy={busy}
          act={act}
          onCancel={() => setScopeOpen(false)}
          onSync={(scope) => {
            setScopeOpen(false);
            onSync(scope);
          }}
        />
      ) : null}

      {open && signInHelp ? (
        <div className="bg-muted/40 space-y-3 rounded-md border p-3">
          <p className="text-muted-foreground text-sm">{signInHelp.summary}</p>

          {signedIn ? (
            <div className="space-y-2 text-sm">
              <p>
                The hub holds a sign-in for <span className="font-medium">{profile.signInState?.host}</span>
                {profile.signInState?.expiresAt
                  ? `, good until ${new Date(profile.signInState.expiresAt).toLocaleTimeString()}`
                  : ""}
                {profile.signInState?.renewable
                  ? ", and renews it on its own before each sync."
                  : ". It has no refresh token, so it will ask again when it lapses."}
              </p>
              <p className="text-muted-foreground text-xs">
                The tokens sit in <code>{profile.signInState?.store}</code>, owner-only and outside the
                repository. They are never sent back to this page.
              </p>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  void act(`${profile.id}-signin`, async () => {
                    await fetch(`/api/hub/oauth?id=${encodeURIComponent(profile.id)}`, {
                      method: "DELETE",
                    });
                    onSaved();
                  })
                }
              >
                <Trash2 />
                Sign out
              </Button>
            </div>
          ) : (
            <>
              <ol className="text-muted-foreground ml-4 list-decimal space-y-1 text-sm">
                {signInHelp.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <Button
                size="sm"
                onClick={() => void beginSignIn()}
                disabled={busy === `${profile.id}-signin` || !profile.host}
              >
                {busy === `${profile.id}-signin` ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
                {authorizeUrl ? "Open the login page again" : "Sign in with OutSystems"}
              </Button>

              {authorizeUrl ? (
                <div className="space-y-2 border-t pt-3">
                  <a
                    className="text-primary inline-flex items-center gap-1 text-sm font-medium hover:underline"
                    href={authorizeUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open {profile.host}&apos;s login page <ExternalLink className="size-3.5" />
                  </a>
                  <p className="text-muted-foreground text-sm">
                    The tenant only ever sends the sign-in back to a loopback address on the machine
                    running this hub. If that machine is this one, the tab finishes by itself and this
                    row turns green. If it is not — the hub is on a server and your browser is not —
                    the tab will fail to load; copy the whole address it tried and paste it here.
                  </p>
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-[18rem] flex-1 space-y-1.5">
                      <Label htmlFor={`${profile.id}-callback`}>Address you landed on</Label>
                      <Input
                        id={`${profile.id}-callback`}
                        value={callback}
                        onChange={(event) => setCallback(event.target.value)}
                        placeholder="http://127.0.0.1:4398/api/hub/oauth/callback?code=…&state=…"
                        autoComplete="off"
                        spellCheck={false}
                      />
                    </div>
                    <Button
                      size="sm"
                      onClick={() => void finishSignIn()}
                      disabled={busy === `${profile.id}-signin` || callback.trim().length === 0}
                    >
                      Finish sign-in
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {open && !signInHelp && profile.secrets.length > 0 ? (
        <div className="bg-muted/40 space-y-3 rounded-md border p-3">
          {help ? (
            <div className="space-y-1.5 text-sm">
              <p className="text-muted-foreground">{help.summary}</p>
              <ol className="text-muted-foreground ml-4 list-decimal space-y-1">
                {help.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              {help.url ? (
                <a
                  className="text-primary inline-flex items-center gap-1 font-medium hover:underline"
                  href={help.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open that page <ExternalLink className="size-3.5" />
                </a>
              ) : null}
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            {profile.secrets.map((secret) => (
              <div key={secret.env} className="space-y-1.5">
                <Label htmlFor={`${profile.id}-${secret.env}`}>{secret.env}</Label>
                <Input
                  id={`${profile.id}-${secret.env}`}
                  type="password"
                  autoComplete="off"
                  value={values[secret.env] ?? ""}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, [secret.env]: event.target.value }))
                  }
                  placeholder={
                    secret.source === "environment"
                      ? "already set in the environment"
                      : secret.source === "stored"
                        ? "stored — type a new value to replace it"
                        : secret.description
                  }
                  disabled={secret.source === "environment"}
                />
                <p className="text-muted-foreground text-xs">{secret.description}</p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => void save()}
              disabled={
                busy === `${profile.id}-secrets` ||
                Object.values(values).every((value) => value.trim().length === 0)
              }
            >
              {busy === `${profile.id}-secrets` ? <Loader2 className="animate-spin" /> : <KeyRound />}
              Save for later syncs
            </Button>
            {stored.length > 0 ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  void act(`${profile.id}-secrets`, async () => {
                    await fetch(
                      `/api/hub/connections?id=${encodeURIComponent(profile.id)}&scope=secrets`,
                      { method: "DELETE" },
                    );
                    onSaved();
                  })
                }
              >
                <Trash2 />
                Forget stored credentials
              </Button>
            ) : null}
          </div>
          <p className="text-muted-foreground text-xs">
            These APIs authenticate as a service client, so there is no browser sign-in to cache. The
            value is sent to this hub on your own machine, written owner-only outside the repository,
            and never returned to the page again.
          </p>
        </div>
      ) : null}
    </div>
  );
}

"use client";

import { useRef, useState } from "react";
import {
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

interface Connector {
  kind: string;
  label: string;
  depth: string;
  requiredSecrets: { env: string; description: string }[];
  credentialHelp?: CredentialHelp;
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
  connector: { label: string; depth: string; credentialHelp?: CredentialHelp };
  secrets: SecretStatus[];
  missingSecrets: { env: string; description: string }[];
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
  const [kind, setKind] = useState("odc");
  const [host, setHost] = useState("");
  const [label, setLabel] = useState("");
  const [newSecrets, setNewSecrets] = useState<Record<string, string>>({});
  const [allowTraditional, setAllowTraditional] = useState(false);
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
  }>(`/api/hub/modules?v=${version}`);
  const imported = (modules.data?.modules ?? []).filter((mod) =>
    (modules.data?.importedSources ?? []).includes(mod.sourceKind),
  );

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

  async function sync(profile: Profile) {
    const result = await act(profile.id, () =>
      postJson<{
        progress?: string[];
        warnings?: string[];
        modules?: unknown[];
        findings?: number;
      }>("/api/hub/sync", { id: profile.id }),
    );
    if (result) {
      setLog([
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

  async function upload(files: FileList) {
    const form = new FormData();
    for (const file of files) form.append("files", file);
    if (allowTraditional) form.append("allowTraditional", "1");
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
            A dropped file is taken as an <strong>ODC asset</strong> — an app (web or mobile), an
            agentic app, a library or a mobile library. A traditional OutSystems 11 module is refused,
            because its <code>.oml</code> is encrypted: read it through Service Studio&apos;s MCP
            server instead, which gives the screens, flows and queries the file cannot.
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
          <label className="text-muted-foreground flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="border-input mt-0.5 size-4 rounded"
              checked={allowTraditional}
              onChange={(event) => setAllowTraditional(event.target.checked)}
            />
            <span>
              Also accept OutSystems 11 files, and files whose platform cannot be proved. They land as
              shells with their gaps recorded, so the audit never claims to have read logic it could
              not see.
            </span>
          </label>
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
              <Label htmlFor="host">{kind === "o11-service-studio" ? "MCP address" : "Host"}</Label>
              <Input
                id="host"
                value={host}
                onChange={(event) => setHost(event.target.value)}
                placeholder={
                  kind === "o11-service-studio"
                    ? "127.0.0.1:19000"
                    : kind === "odc"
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
                  onSync={() => void sync(profile)}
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

      {log.length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">What happened</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="text-muted-foreground space-y-1 font-mono text-xs">
              {log.map((line, index) => (
                <li key={`${index}-${line}`}>{line}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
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
  onSync: () => void;
  onSaved: () => void;
  act: <T>(id: string, run: () => Promise<T>) => Promise<T | undefined>;
}) {
  const needsCredentials = profile.missingSecrets.length > 0;
  const [open, setOpen] = useState(needsCredentials);
  const [values, setValues] = useState<Record<string, string>>({});
  const help = profile.connector.credentialHelp;
  const stored = profile.secrets.filter((secret) => secret.source === "stored");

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
          {profile.secrets.length > 0 ? (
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
          {profile.secrets.length > 0 ? (
            <Button size="sm" variant="outline" onClick={() => setOpen((value) => !value)}>
              <KeyRound />
              {needsCredentials ? "Enter credentials" : "Credentials"}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant={needsCredentials ? "ghost" : "secondary"}
            onClick={onSync}
            disabled={busy === profile.id || needsCredentials}
            title={
              needsCredentials ? "Enter this connection's credentials first" : "Read this environment"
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

      {open && profile.secrets.length > 0 ? (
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

"use client";

import { useRef, useState } from "react";
import { Loader2, Plug, RefreshCw, Trash2, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postForm, postJson, num } from "./lib";
import { useHubData } from "./use-hub-data";

interface Connector {
  kind: string;
  label: string;
  depth: string;
  requiredSecrets: { env: string; description: string }[];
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
  connector: { label: string; depth: string };
  missingSecrets: { env: string; description: string }[];
}

export function SyncTab({ onChanged }: { onChanged: () => Promise<void> }) {
  const [version, setVersion] = useState(0);
  const connections = useHubData<{ connectors: Connector[]; profiles: Profile[] }>(
    `/api/hub/connections?v=${version}`,
  );
  const connectors = connections.data?.connectors ?? [];
  const profiles = connections.data?.profiles ?? [];
  const [kind, setKind] = useState("odc");
  const [host, setHost] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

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
      });
      setHost("");
      setLabel("");
      await reload();
    });
  }

  async function sync(profile: Profile) {
    const result = await act(profile.id, () =>
      postJson<{ progress?: string[]; warnings?: string[]; modules?: unknown[]; findings?: number }>(
        "/api/hub/sync",
        { id: profile.id },
      ),
    );
    if (result) {
      setLog([...(result.progress ?? []), ...(result.warnings ?? []), `${result.findings ?? 0} findings after sync.`]);
      await reload();
      await onChanged();
    }
  }

  async function upload(files: FileList) {
    const form = new FormData();
    for (const file of files) form.append("files", file);
    const result = await act("upload", () =>
      postForm<{ notes: string[]; modules: number; findings: number }>("/api/hub/upload", form),
    );
    if (result) {
      setLog([...result.notes, `Cache now holds ${result.modules} module(s) and ${result.findings} findings.`]);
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
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium">Connect an environment once</CardTitle>
          <CardDescription>
            Credentials are read from environment variables at the moment of a sync and never stored
            with the connection. In Cloud Agents, add them under Cloud Agents &gt; Secrets in the Cursor
            Dashboard; locally, export them in the shell that starts the hub.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="kind">Connector</Label>
              <select
                id="kind"
                value={kind}
                onChange={(event) => setKind(event.target.value)}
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
              <Label htmlFor="host">Host</Label>
              <Input
                id="host"
                value={host}
                onChange={(event) => setHost(event.target.value)}
                placeholder="mytenant.outsystems.dev"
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

          <p className="text-muted-foreground text-sm">
            {connectors.find((connector) => connector.kind === kind)?.depth}
          </p>

          <div className="space-y-2">
            {profiles.length === 0 ? (
              <p className="text-muted-foreground text-sm">No connections yet.</p>
            ) : (
              profiles.map((profile) => (
                <div
                  key={profile.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2.5"
                >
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
                    {profile.missingSecrets.length > 0 ? (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        needs {profile.missingSecrets.map((secret) => secret.env).join(", ")}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void sync(profile)}
                      disabled={busy === profile.id}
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
                          await reload();
                        })
                      }
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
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

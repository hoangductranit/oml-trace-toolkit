import fs from "node:fs";
import path from "node:path";
import { hubDir } from "../db/connection";
import type { Connector, ConnectionProfile, ConnectorContext, ConnectorResult } from "./types";
import { odcConnector } from "./odc";
import { odcMcpConnector } from "./odc-mcp";
import { lifeTimeConnector, serviceCenterConnector, serviceStudioConnector } from "./o11";

import { normalizeHost } from "./types";
import { readStoredSecret, storedSecretNames } from "./vault";

export * from "./types";
export * from "./vault";
export * from "./oauth";
export * from "./oauth-store";
export * from "./mcp-client";
export { odcConnector } from "./odc";
export { odcMcpConnector } from "./odc-mcp";
export { lifeTimeConnector, serviceCenterConnector, serviceStudioConnector } from "./o11";

export const CONNECTORS: Connector[] = [
  odcMcpConnector,
  serviceStudioConnector,
  lifeTimeConnector,
  serviceCenterConnector,
  odcConnector,
];

export function connectorFor(kind: ConnectionProfile["kind"]): Connector {
  const connector = CONNECTORS.find((c) => c.kind === kind);
  if (!connector) throw new Error(`No connector for ${kind}.`);
  return connector;
}

/* ------------------------------------------------------- profile storage */

const PROFILES_FILE = "connections.json";

function profilesPath(): string {
  return path.join(hubDir(), PROFILES_FILE);
}

/**
 * Connection profiles live next to the cache, not in the repository, and hold no
 * credential values — only the names of the environment variables that carry
 * them.
 */
export function loadProfiles(): ConnectionProfile[] {
  const file = profilesPath();
  if (!fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!Array.isArray(parsed)) return [];
    // A profile saved before the host was normalised is repaired on the way out,
    // so an older file does not keep failing every sync.
    return (parsed as ConnectionProfile[]).map((profile) => ({
      ...profile,
      host: normalizeHost(profile.host),
    }));
  } catch {
    return [];
  }
}

export function saveProfiles(profiles: ConnectionProfile[]): void {
  const dir = hubDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(profilesPath(), `${JSON.stringify(profiles, null, 2)}\n`, "utf8");
}

export function upsertProfile(profile: ConnectionProfile): ConnectionProfile[] {
  const profiles = loadProfiles();
  const index = profiles.findIndex((p) => p.id === profile.id);
  if (index >= 0) profiles[index] = profile;
  else profiles.push(profile);
  saveProfiles(profiles);
  return profiles;
}

export function removeProfile(id: string): ConnectionProfile[] {
  const profiles = loadProfiles().filter((p) => p.id !== id);
  saveProfiles(profiles);
  return profiles;
}

/**
 * A credential comes from the environment first, and from the connection's own
 * stored credentials second, so a shared machine can keep everything in the
 * shell while a laptop can type it once.
 */
export function secretReader(profileId?: string): ConnectorContext["secret"] {
  return (name: string) => {
    const fromEnv = process.env[name];
    if (fromEnv && fromEnv.trim().length > 0) return fromEnv;
    return profileId ? readStoredSecret(profileId, name) : undefined;
  };
}

/** Where each of a connection's credentials is coming from, for the UI. */
export function secretSources(profile: ConnectionProfile): {
  env: string;
  description: string;
  source: "environment" | "stored" | "missing";
}[] {
  const connector = connectorFor(profile.kind);
  const stored = new Set(storedSecretNames(profile.id));
  return connector.requiredSecrets.map((secret) => {
    const name = Object.values(profile.secretEnv ?? {}).find((v) => v === secret.env) ?? secret.env;
    const fromEnv = process.env[name];
    const source =
      fromEnv && fromEnv.trim().length > 0 ? "environment" : stored.has(name) ? "stored" : "missing";
    return { ...secret, source };
  });
}

export async function syncProfile(
  profile: ConnectionProfile,
  options: { include?: string[]; onProgress?: (message: string) => void } = {},
): Promise<ConnectorResult> {
  const connector = connectorFor(profile.kind);
  const result = await connector.fetchPortfolio(profile, {
    secret: secretReader(profile.id),
    include: options.include,
    onProgress: options.onProgress,
  });

  upsertProfile({
    ...profile,
    lastSyncAt: new Date().toISOString(),
    lastSyncModules: result.portfolio.modules.length,
  });
  return result;
}

/** Which credentials a profile still needs, so the UI can say so before a sync. */
export function missingSecrets(profile: ConnectionProfile): { env: string; description: string }[] {
  return secretSources(profile)
    .filter((secret) => secret.source === "missing")
    .map(({ env, description }) => ({ env, description }));
}

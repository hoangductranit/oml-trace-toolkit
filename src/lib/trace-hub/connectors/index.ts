import fs from "node:fs";
import path from "node:path";
import { hubDir } from "../db/connection";
import type { Connector, ConnectionProfile, ConnectorContext, ConnectorResult } from "./types";
import { odcConnector } from "./odc";
import { lifeTimeConnector, serviceCenterConnector, serviceStudioConnector } from "./o11";

export * from "./types";
export { odcConnector } from "./odc";
export { lifeTimeConnector, serviceCenterConnector, serviceStudioConnector } from "./o11";

export const CONNECTORS: Connector[] = [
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
    return Array.isArray(parsed) ? (parsed as ConnectionProfile[]) : [];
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

/** Secrets come from the process environment only, so none is ever persisted. */
export function envSecretReader(): ConnectorContext["secret"] {
  return (name: string) => {
    const value = process.env[name];
    return value && value.trim().length > 0 ? value : undefined;
  };
}

export async function syncProfile(
  profile: ConnectionProfile,
  options: { include?: string[]; onProgress?: (message: string) => void } = {},
): Promise<ConnectorResult> {
  const connector = connectorFor(profile.kind);
  const result = await connector.fetchPortfolio(profile, {
    secret: envSecretReader(),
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

/** Which secrets a profile still needs, so the UI can say so before a sync. */
export function missingSecrets(profile: ConnectionProfile): { env: string; description: string }[] {
  const connector = connectorFor(profile.kind);
  const read = envSecretReader();
  return connector.requiredSecrets.filter((secret) => {
    const name =
      Object.values(profile.secretEnv ?? {}).find((v) => v === secret.env) ?? secret.env;
    return read(name) === undefined;
  });
}

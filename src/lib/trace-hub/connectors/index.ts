import fs from "node:fs";
import path from "node:path";
import { hubDir } from "../db/connection";
import type {
  AssetCatalog,
  EnvironmentOption,
  IncludeMatch,
  Connector,
  ConnectionProfile,
  ConnectorContext,
  ConnectorResult,
} from "./types";
import { odcConnector } from "./odc";
import { odcMcpConnector } from "./odc-mcp";
import { odcStudioConnector } from "./odc-studio";
import { lifeTimeConnector, serviceCenterConnector } from "./o11";
import { serviceStudioConnector } from "./service-studio";

import { normalizeHost } from "./types";
import { readStoredSecret, storedSecretNames } from "./vault";

export * from "./types";
export * from "./vault";
export * from "./oauth";
export * from "./oauth-store";
export * from "./mcp-client";
export { odcConnector } from "./odc";
export { odcMcpConnector, describeCatalog } from "./odc-mcp";
export { odcStudioConnector, discover as discoverStudioFiles, studioRoots } from "./odc-studio";
export { lifeTimeConnector, serviceCenterConnector } from "./o11";
export {
  serviceStudioConnector,
  describeStudio,
  studioEndpoint,
  studioUrlFrom,
  STUDIO_MCP_URL,
} from "./service-studio";

export const CONNECTORS: Connector[] = [
  odcMcpConnector,
  odcStudioConnector,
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

/**
 * What one connection could read, without reading any of it.
 *
 * This is what the Sync button asks for first, so a person picks the app they
 * care about instead of pulling a whole tenant into the cache.
 */
export async function listAssets(
  profile: ConnectionProfile,
  environment?: string,
): Promise<AssetCatalog | undefined> {
  const connector = connectorFor(profile.kind);
  if (!connector.listAssets) return undefined;
  return connector.listAssets(profile, { secret: secretReader(profile.id), environment });
}

/**
 * The environments a connection could read, and whether choosing one changes
 * anything. A connector that reads a model rather than a deployment answers
 * `scoped: false`, and the picker says so instead of offering a false choice.
 */
export async function listEnvironments(profile: ConnectionProfile): Promise<{
  scoped: boolean;
  environments: EnvironmentOption[];
  current?: string;
}> {
  const connector = connectorFor(profile.kind);
  const scoped = connector.environmentScoped ?? false;
  if (!connector.listEnvironments) {
    return { scoped, environments: [], current: profile.environment };
  }
  try {
    return {
      scoped,
      environments: await connector.listEnvironments(profile, { secret: secretReader(profile.id) }),
      current: profile.environment,
    };
  } catch {
    // An environment listing is a convenience: a tenant that will not give one
    // should not stop a sync, which can still use the connection's own.
    return { scoped, environments: [], current: profile.environment };
  }
}

export interface SyncOptions {
  /** Names to read. Empty or absent means everything the environment lists. */
  include?: string[];
  /** How those names are compared; exact, as a choice from a list, by default. */
  includeMatch?: IncludeMatch;
  /** Environment to read this time, by name or key. */
  environment?: string;
  /** Keep that environment as the connection's own for later syncs. */
  rememberEnvironment?: boolean;
  /** Also read what the chosen assets reference, and what those reference. */
  withDependencies?: boolean;
  /** How many times to follow references outward. */
  maxRounds?: number;
  onProgress?: (message: string) => void;
}

export async function syncProfile(
  profile: ConnectionProfile,
  options: SyncOptions = {},
): Promise<ConnectorResult> {
  const connector = connectorFor(profile.kind);
  const include = options.include ?? profile.include;
  const narrowed = (include?.length ?? 0) > 0;
  const ctx = {
    secret: secretReader(profile.id),
    includeMatch: options.includeMatch ?? profile.includeMatch,
    environment: options.environment ?? profile.environment,
    onProgress: options.onProgress,
  };

  const result = await connector.fetchPortfolio(profile, { ...ctx, include });

  // A chosen app is rarely self-contained: its entities and actions come from
  // libraries, and auditing it without them turns every real reference into an
  // unresolved one. So when asked, follow the references outward from what was
  // chosen -- and only from what was chosen, which is the point of picking.
  if (narrowed && options.withDependencies) {
    const rounds = Math.max(1, options.maxRounds ?? 3);
    const have = new Map(result.portfolio.modules.map((mod) => [mod.name.toLowerCase(), mod]));
    const asked = new Set(include!.map((name) => name.toLowerCase()));

    for (let round = 1; round <= rounds; round += 1) {
      const next = [
        ...new Set(
          [...have.values()]
            .flatMap((mod) => mod.dependencies.map((dep) => dep.module))
            .filter((name) => name && !have.has(name.toLowerCase()) && !asked.has(name.toLowerCase())),
        ),
      ];
      if (next.length === 0) break;

      options.onProgress?.(
        `Following ${next.length} reference(s) out of the chosen apps: ${next.join(", ")}`,
      );
      for (const name of next) asked.add(name.toLowerCase());

      const more = await connector.fetchPortfolio(profile, { ...ctx, include: next });
      const added: string[] = [];
      for (const mod of more.portfolio.modules) {
        const key = mod.name.toLowerCase();
        if (have.has(key)) continue;
        have.set(key, mod);
        added.push(mod.name);
      }
      result.notes.push(
        added.length > 0
          ? `Reference round ${round} added ${added.join(", ")}.`
          : `Reference round ${round} found nothing new to read.`,
      );
      result.warnings.push(...more.warnings);
      if (added.length === 0) break;
    }

    // Something referenced but never read is a real gap, not a silent one: the
    // graph will show it as unresolved, and this says why.
    const unread = [
      ...new Set(
        [...have.values()]
          .flatMap((mod) => mod.dependencies.map((dep) => dep.module))
          .filter((name) => name && !have.has(name.toLowerCase())),
      ),
    ];
    if (unread.length > 0) {
      result.warnings.push(
        `Referenced but not read: ${unread.join(", ")}. The environment's listing does not offer ` +
          `them by those names — a platform library such as OutSystemsUI is the usual reason — so ` +
          `the graph shows those references as unresolved.`,
      );
    }
    result.portfolio.modules = [...have.values()];
  }

  // Each reference round re-reads the connection, so a fact about the tenant —
  // a lookup it does not offer — would otherwise be repeated per round.
  result.notes = [...new Set(result.notes)];
  result.warnings = [...new Set(result.warnings)];

  upsertProfile({
    ...profile,
    environment:
      options.rememberEnvironment && options.environment
        ? options.environment
        : profile.environment,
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

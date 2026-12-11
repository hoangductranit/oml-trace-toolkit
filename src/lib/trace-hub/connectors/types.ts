import type { OmlModule, Platform, Portfolio } from "../types";

/**
 * A connection is made once and then not needed again.
 *
 * The profile that is written to disk holds hosts and ids only. Credentials are
 * read from environment variables at the moment of a sync, by the names recorded
 * in `secretEnv`, so nothing secret is ever written into the cache or the repo.
 */
export type ConnectorKind =
  | "o11-service-studio"
  | "o11-service-center"
  | "o11-lifetime"
  | "odc";

export interface ConnectionProfile {
  id: string;
  label: string;
  platform: Platform;
  kind: ConnectorKind;
  /** Portfolio id this connection writes into. */
  portfolioId: string;
  /** Tenant or environment host, without a scheme. */
  host?: string;
  /** Service Studio's local MCP endpoint, for the O11 in-process server. */
  mcpUrl?: string;
  /** Environment or stage name, where the API needs one. */
  environment?: string;
  /** Variable names (not values) that carry this connection's credentials. */
  secretEnv?: Record<string, string>;
  /** Only sync modules whose name matches one of these (substring, case-insensitive). */
  include?: string[];
  createdAt: string;
  lastSyncAt?: string;
  lastSyncModules?: number;
}

export interface ConnectorResult {
  portfolio: Portfolio;
  /** What the connector did, in the order it did it. */
  notes: string[];
  /** Problems that did not stop the sync but limit what was read. */
  warnings: string[];
}

export interface ConnectorContext {
  /** Resolves a credential by its environment variable name. */
  secret: (envName: string) => string | undefined;
  /** Only these modules are wanted, when the profile narrowed the sync. */
  include?: string[];
  /** Hook for progress, so the CLI and the web route can both report it. */
  onProgress?: (message: string) => void;
}

export interface Connector {
  kind: ConnectorKind;
  label: string;
  /** What this connector can read, shown before a sync so expectations are right. */
  depth: string;
  /** Environment variables it needs, with what each one is. */
  requiredSecrets: { env: string; description: string }[];
  fetchPortfolio(profile: ConnectionProfile, ctx: ConnectorContext): Promise<ConnectorResult>;
}

export function matchesInclude(name: string, include?: string[]): boolean {
  if (!include || include.length === 0) return true;
  const lower = name.toLowerCase();
  return include.some((i) => lower.includes(i.toLowerCase()));
}

export function emptyPortfolio(profile: ConnectionProfile, modules: OmlModule[]): Portfolio {
  return {
    id: profile.portfolioId,
    name: profile.label,
    syncedAt: new Date().toISOString(),
    environment: {
      platform: profile.platform,
      host: profile.host,
      stage: profile.environment,
    },
    modules,
  };
}

export class ConnectorError extends Error {
  constructor(
    message: string,
    readonly hint?: string,
  ) {
    super(message);
    this.name = "ConnectorError";
  }
}

/** One fetch with a timeout, so a hung environment does not hang the sync. */
export async function httpJson<T>(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const { timeoutMs = 30_000, ...rest } = init;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...rest, signal: controller.signal });
    const text = await response.text();
    if (!response.ok) {
      throw new ConnectorError(
        `${response.status} ${response.statusText} from ${new URL(url).pathname}`,
        text.slice(0, 400),
      );
    }
    return text ? (JSON.parse(text) as T) : ({} as T);
  } finally {
    clearTimeout(timer);
  }
}

export async function httpBinary(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<Buffer> {
  const { timeoutMs = 120_000, ...rest } = init;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...rest, signal: controller.signal });
    if (!response.ok) {
      throw new ConnectorError(
        `${response.status} ${response.statusText} while downloading ${new URL(url).pathname}`,
      );
    }
    return Buffer.from(await response.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

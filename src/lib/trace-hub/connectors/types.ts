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
  | "odc"
  | "odc-mcp"
  | "odc-studio";

/** Exact is a choice from a list; substring is a pattern like `Claims_`. */
export type IncludeMatch = "exact" | "substring";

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
  /** A folder on this machine to read, for the ODC Studio connection. */
  localPath?: string;
  /** Environment or stage name, where the API needs one. */
  environment?: string;
  /** Variable names (not values) that carry this connection's credentials. */
  secretEnv?: Record<string, string>;
  /** Only sync modules named here (exact, case-insensitive, unless includeMatch says otherwise). */
  include?: string[];
  /** How `include` is compared. Exact by default; substring for a prefix like `Claims_`. */
  includeMatch?: IncludeMatch;
  createdAt: string;
  lastSyncAt?: string;
  lastSyncModules?: number;
}

/**
 * One thing a connection could read, as the environment lists it.
 *
 * This is the cheap half of a sync: a name, a key and a kind, with nothing of
 * the asset's contents, so a person can pick what they want read before any of
 * it is read. An environment with two hundred apps should not have all two
 * hundred pulled in because somebody wanted one.
 */
export interface AssetSummary {
  key: string;
  name: string;
  platform: Platform;
  /** What the environment calls it: an app, a library, a module. */
  kind?: string;
  description?: string;
  /** Names this asset references, when the listing already carries them. */
  references?: string[];
}

export interface AssetCatalog {
  assets: AssetSummary[];
  notes: string[];
  warnings: string[];
}

/**
 * One environment a connection could read from.
 *
 * Two environments can share a name in different asset portfolios, which is why
 * the portfolio travels with it: "Development" alone does not identify one.
 */
export interface EnvironmentOption {
  key: string;
  name: string;
  /** Asset portfolio this environment belongs to, where the platform has them. */
  portfolio?: string;
  /** True for the one a sync would use when nothing is chosen. */
  isDefault?: boolean;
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
  /** How to compare `include` against an asset name. */
  includeMatch?: IncludeMatch;
  /** Environment to read, by name or key, overriding the connection's own. */
  environment?: string;
  /** Hook for progress, so the CLI and the web route can both report it. */
  onProgress?: (message: string) => void;
  /**
   * Overrides the HTTP client. Only a test passes this; it is how a connector
   * that talks to a tenant can be exercised without a network.
   */
  fetchImpl?: typeof fetch;
}

export interface Connector {
  kind: ConnectorKind;
  label: string;
  /** What this connector can read, shown before a sync so expectations are right. */
  depth: string;
  /** Environment variables it needs, with what each one is. */
  requiredSecrets: { env: string; description: string }[];
  /**
   * Where the credential is minted. None of these APIs has an interactive
   * browser sign-in, so the UI shows these steps instead of a login button.
   */
  credentialHelp?: {
    /** One line on what kind of credential this is. */
    summary: string;
    /** Path through the portal, in the order it is clicked. */
    steps: string[];
    /** Page to open, when the host is known. */
    url?: (profile: Pick<ConnectionProfile, "host">) => string | undefined;
  };
  /**
   * Set instead of `credentialHelp` when the connector signs a person in
   * through their browser. Such a connector needs no credential at all: the
   * tenant registers the hub on the spot, and the refresh token it gives back
   * is what keeps the connection alive.
   */
  signIn?: {
    summary: string;
    steps: string[];
  };
  fetchPortfolio(profile: ConnectionProfile, ctx: ConnectorContext): Promise<ConnectorResult>;
  /**
   * Lists what this environment holds, without reading any of it.
   *
   * A connector that leaves this out has no listing to offer — Service Center
   * is the case, since its endpoint can only be asked for a module by name — and
   * the UI then asks for names instead of showing a list.
   */
  listAssets?(profile: ConnectionProfile, ctx: ConnectorContext): Promise<AssetCatalog>;
  /**
   * Whether choosing an environment changes what this connector reads.
   *
   * It does for the ones that read a deployment: a different environment holds
   * different revisions. It does not for the ODC tenant's own indexes, which are
   * tenant-wide, and saying otherwise would be a claim the data cannot support.
   */
  environmentScoped?: boolean;
  /** The environments this connection could read, for the picker. */
  listEnvironments?(
    profile: ConnectionProfile,
    ctx: ConnectorContext,
  ): Promise<EnvironmentOption[]>;
}

/**
 * Keeps only the host out of whatever was typed.
 *
 * People paste what they have: a full portal URL, an MCP endpoint, a host with a
 * trailing slash. Every API path is built from the host alone, so a leftover
 * scheme or path turns into a 404 on the first call.
 */
export function normalizeHost(input?: string): string | undefined {
  if (!input) return undefined;
  const value = input
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
    .replace(/^www\./i, "")
    .split(/[/?#]/)[0];
  return value.length > 0 ? value : undefined;
}

/**
 * Whether one asset is in scope.
 *
 * Exact by default, because a name that came from a picker is a choice, not a
 * pattern: asking for KidStart and getting KidStartBilling and KidStartCore as
 * well is the opposite of narrowing a sync. Substring stays available for a
 * profile that deliberately holds a prefix like `Claims_`.
 */
export function matchesInclude(
  name: string,
  include?: string[],
  mode: IncludeMatch = "exact",
): boolean {
  if (!include || include.length === 0) return true;
  const lower = name.toLowerCase();
  return include.some((entry) => {
    const wanted = entry.trim().toLowerCase();
    if (wanted.length === 0) return false;
    return mode === "substring" ? lower.includes(wanted) : lower === wanted;
  });
}

/**
 * The portfolio a sync writes into. `stage` is the environment it was actually
 * read from, which is not always the connection's saved one: a sync can be
 * pointed at another environment for that run.
 */
export function emptyPortfolio(
  profile: ConnectionProfile,
  modules: OmlModule[],
  stage?: string,
): Portfolio {
  return {
    id: profile.portfolioId,
    name: profile.label,
    syncedAt: new Date().toISOString(),
    environment: {
      platform: profile.platform,
      host: profile.host,
      stage: stage ?? profile.environment,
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

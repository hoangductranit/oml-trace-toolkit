import crypto from "node:crypto";

/**
 * Browser sign-in for an ODC tenant's MCP endpoint.
 *
 * This is the one OutSystems surface that needs no key and no secret. The MCP
 * endpoint answers an unauthenticated call with `WWW-Authenticate`, points at
 * its own authorization server, and that server registers a client on the spot
 * (RFC 7591) with `token_endpoint_auth_method: none`. So the hub registers
 * itself, sends the person to the tenant's normal login page, and trades the
 * code it gets back for an access token and a refresh token. After that the
 * refresh token keeps the connection alive and nobody types a credential again.
 *
 * Everything here takes `fetchImpl`, so the whole flow is testable against a
 * local server with no network.
 */

export type FetchLike = typeof fetch;

export interface McpAuthServer {
  /** The MCP endpoint this token will be used against. */
  resource: string;
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint?: string;
  /** Which code challenge methods the server accepts. */
  codeChallengeMethods: string[];
}

export interface Pkce {
  verifier: string;
  challenge: string;
}

export interface TokenSet {
  accessToken: string;
  refreshToken?: string;
  /** Epoch milliseconds. Absent when the server did not say. */
  expiresAt?: number;
  scope?: string;
  tokenType: string;
}

export class OAuthError extends Error {
  constructor(
    message: string,
    readonly hint?: string,
  ) {
    super(message);
    this.name = "OAuthError";
  }
}

function base64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The MCP endpoint for a tenant host. */
export function mcpEndpoint(host: string): string {
  return `https://${host.replace(/\/+$/, "")}/mcp`;
}

async function readJson(response: Response, what: string): Promise<Record<string, unknown>> {
  const text = await response.text();
  if (!response.ok) {
    throw new OAuthError(
      `${what} failed: ${response.status} ${response.statusText}`,
      text.slice(0, 500),
    );
  }
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new OAuthError(`${what} did not answer with JSON.`, text.slice(0, 300));
  }
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * Finds the authorization server the way a spec-compliant MCP client does:
 * the resource's own metadata first, then the usual well-known paths.
 *
 * The tenant publishes two of them. The realm's own metadata needs a registered
 * client, and its dynamic registration is closed to untrusted hosts; the one
 * scoped to `/mcp` registers anybody and proxies to the same login. So the
 * `/mcp`-scoped server is preferred whenever it answers.
 */
export async function discoverMcpAuth(host: string, fetchImpl: FetchLike = fetch): Promise<McpAuthServer> {
  const resource = mcpEndpoint(host);
  const base = new URL(resource);
  const candidates = [
    `${base.origin}/.well-known/oauth-authorization-server/mcp`,
    `${resource}/.well-known/oauth-authorization-server`,
    `${base.origin}/.well-known/oauth-authorization-server`,
  ];

  const problems: string[] = [];
  for (const url of candidates) {
    let metadata: Record<string, unknown>;
    try {
      const response = await fetchImpl(url, { headers: { accept: "application/json" } });
      if (!response.ok) {
        problems.push(`${url} answered ${response.status}`);
        continue;
      }
      metadata = (await response.json()) as Record<string, unknown>;
    } catch (error) {
      problems.push(`${url}: ${(error as Error).message}`);
      continue;
    }

    const authorizationEndpoint = str(metadata.authorization_endpoint);
    const tokenEndpoint = str(metadata.token_endpoint);
    if (!authorizationEndpoint || !tokenEndpoint) {
      problems.push(`${url} named no authorization or token endpoint`);
      continue;
    }
    const methods = Array.isArray(metadata.code_challenge_methods_supported)
      ? (metadata.code_challenge_methods_supported as unknown[]).filter(
          (m): m is string => typeof m === "string",
        )
      : [];
    return {
      resource,
      issuer: str(metadata.issuer) ?? base.origin,
      authorizationEndpoint,
      tokenEndpoint,
      registrationEndpoint: str(metadata.registration_endpoint),
      codeChallengeMethods: methods,
    };
  }

  throw new OAuthError(
    `${host} did not publish an OAuth authorization server for its MCP endpoint.`,
    problems.join("; "),
  );
}

/**
 * Registers this hub as a public client for one loopback callback.
 *
 * The server only accepts an `http` loopback redirect — no https, no custom
 * scheme — because the token belongs to the machine that signed in. The client
 * id it returns carries the tenant and the callback inside it, so it is good
 * for that callback alone and is worth nothing on its own.
 */
export async function registerLoopbackClient(
  server: McpAuthServer,
  redirectUri: string,
  fetchImpl: FetchLike = fetch,
): Promise<string> {
  if (!server.registrationEndpoint) {
    throw new OAuthError(
      "This tenant's MCP authorization server does not register clients dynamically.",
      "Without dynamic registration there is no browser sign-in, so use the ODC connector with an API client instead.",
    );
  }
  const url = new URL(redirectUri);
  if (url.protocol !== "http:" || !isLoopbackHost(url.hostname)) {
    throw new OAuthError(
      `The sign-in can only come back to a loopback address, so ${redirectUri} cannot be registered.`,
      "Run the hub on the machine you sign in from, or finish the sign-in by pasting the address you land on.",
    );
  }

  const payload = await readJson(
    await fetchImpl(server.registrationEndpoint, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        client_name: "OML Trace Hub",
        redirect_uris: [redirectUri],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      }),
    }),
    "Registering the hub as a client",
  );

  const clientId = str(payload.client_id);
  if (!clientId) throw new OAuthError("The registration answered without a client id.");
  return clientId;
}

export function isLoopbackHost(hostname: string): boolean {
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]" || hostname === "::1";
}

export function createPkce(): Pkce {
  const verifier = base64url(crypto.randomBytes(32));
  const challenge = base64url(crypto.createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

export function buildAuthorizeUrl(
  server: McpAuthServer,
  params: { clientId: string; redirectUri: string; challenge: string; state: string },
): string {
  const url = new URL(server.authorizationEndpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("code_challenge", params.challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", params.state);
  url.searchParams.set("resource", server.resource);
  return url.toString();
}

function toTokenSet(payload: Record<string, unknown>): TokenSet {
  const accessToken = str(payload.access_token);
  if (!accessToken) {
    throw new OAuthError(
      "The tenant answered without an access token.",
      str(payload.error_description) ?? str(payload.error),
    );
  }
  const expiresIn = typeof payload.expires_in === "number" ? payload.expires_in : undefined;
  return {
    accessToken,
    refreshToken: str(payload.refresh_token),
    expiresAt: expiresIn ? Date.now() + expiresIn * 1000 : undefined,
    scope: str(payload.scope),
    tokenType: str(payload.token_type) ?? "Bearer",
  };
}

export async function exchangeCode(
  server: McpAuthServer,
  params: { code: string; clientId: string; redirectUri: string; verifier: string },
  fetchImpl: FetchLike = fetch,
): Promise<TokenSet> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: params.code,
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    code_verifier: params.verifier,
    resource: server.resource,
  });
  return toTokenSet(
    await readJson(
      await fetchImpl(server.tokenEndpoint, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
        body: body.toString(),
      }),
      "Trading the sign-in code for a token",
    ),
  );
}

export async function refreshTokens(
  server: McpAuthServer,
  params: { refreshToken: string; clientId: string },
  fetchImpl: FetchLike = fetch,
): Promise<TokenSet> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: params.refreshToken,
    client_id: params.clientId,
    resource: server.resource,
  });
  const next = toTokenSet(
    await readJson(
      await fetchImpl(server.tokenEndpoint, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
        body: body.toString(),
      }),
      "Renewing the token",
    ),
  );
  // A server that rotates refresh tokens sends a new one; one that does not
  // expects the old one to be kept.
  return { ...next, refreshToken: next.refreshToken ?? params.refreshToken };
}

/**
 * Takes the sign-in code out of whatever the person has in hand.
 *
 * When the hub runs on another machine, the browser cannot reach the loopback
 * callback, so the address bar is where the code ends up. Accepts the whole URL,
 * a bare query string, or the code on its own.
 */
export function parseCallback(input: string): { code?: string; state?: string; error?: string } {
  const value = input.trim();
  if (value.length === 0) return { error: "Nothing was pasted." };

  const query = value.includes("?") ? value.slice(value.indexOf("?") + 1) : value.includes("=") ? value : "";
  if (query) {
    const params = new URLSearchParams(query.replace(/^#/, ""));
    const error = params.get("error");
    if (error) {
      return { error: params.get("error_description") ?? error };
    }
    const code = params.get("code");
    if (code) return { code, state: params.get("state") ?? undefined };
    return { error: "That address carries no sign-in code." };
  }

  // A bare code: opaque, but it cannot contain a space or a scheme.
  if (/^[A-Za-z0-9._~\-+/=]+$/.test(value)) return { code: value };
  return { error: "That does not look like a sign-in code or a callback address." };
}

export function tokenIsFresh(token: Pick<TokenSet, "expiresAt">, skewMs = 60_000): boolean {
  if (!token.expiresAt) return true;
  return token.expiresAt - skewMs > Date.now();
}

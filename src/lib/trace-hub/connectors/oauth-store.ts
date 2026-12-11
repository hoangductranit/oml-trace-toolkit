import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { hubDir } from "../db/connection";
import {
  buildAuthorizeUrl,
  createPkce,
  discoverMcpAuth,
  exchangeCode,
  isLoopbackHost,
  mcpEndpoint,
  OAuthError,
  parseCallback,
  refreshTokens,
  registerLoopbackClient,
  tokenIsFresh,
  type FetchLike,
  type McpAuthServer,
  type TokenSet,
} from "./oauth";

/**
 * The signed-in state of a connection: the client the hub registered for it,
 * and the tokens the tenant gave back.
 *
 * It lives beside the cache in `.oml-hub/`, owner-only, never in the repository
 * — the same treatment as a typed credential, because a refresh token is one.
 * A sign-in in progress is kept here too: the PKCE verifier has to survive the
 * round trip through the browser, and it is worthless once the code is traded.
 */
const TOKENS_FILE = "oauth.json";

export interface StoredSignIn {
  host: string;
  clientId: string;
  redirectUri: string;
  tokens: TokenSet;
  signedInAt: string;
  /** Where the hub last read this tenant's tools, for the UI. */
  lastUsedAt?: string;
}

export interface PendingSignIn {
  host: string;
  clientId: string;
  redirectUri: string;
  verifier: string;
  state: string;
  startedAt: string;
  authorizeUrl: string;
}

interface Store {
  signedIn?: Record<string, StoredSignIn>;
  pending?: Record<string, PendingSignIn>;
}

function storePath(): string {
  return path.join(hubDir(), TOKENS_FILE);
}

function read(): Store {
  const file = storePath();
  if (!fs.existsSync(file)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Store) : {};
  } catch {
    return {};
  }
}

function write(store: Store): void {
  const dir = hubDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = storePath();
  fs.writeFileSync(file, `${JSON.stringify(store, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
    fs.chmodSync(dir, 0o700);
  } catch {
    /* a filesystem without POSIX modes */
  }
}

export function signInLocation(): string {
  return storePath();
}

export function readSignIn(profileId: string): StoredSignIn | undefined {
  return read().signedIn?.[profileId];
}

export function readPending(profileId: string): PendingSignIn | undefined {
  return read().pending?.[profileId];
}

export function forgetSignIn(profileId: string): void {
  const store = read();
  let changed = false;
  if (store.signedIn?.[profileId]) {
    delete store.signedIn[profileId];
    changed = true;
  }
  if (store.pending?.[profileId]) {
    delete store.pending[profileId];
    changed = true;
  }
  if (changed) write(store);
}

function saveSignIn(profileId: string, signIn: StoredSignIn): void {
  const store = read();
  store.signedIn = { ...(store.signedIn ?? {}), [profileId]: signIn };
  if (store.pending?.[profileId]) delete store.pending[profileId];
  write(store);
}

/**
 * What the hub shows about a connection without ever handing a token back to
 * the page: whether it is signed in, to which tenant, and until when.
 */
export interface SignInStatus {
  signedIn: boolean;
  host?: string;
  signedInAt?: string;
  expiresAt?: number;
  /** True when the access token has lapsed but a refresh token can renew it. */
  renewable: boolean;
  pending?: { authorizeUrl: string; startedAt: string; redirectUri: string };
  store: string;
}

export function signInStatus(profileId: string): SignInStatus {
  const signIn = readSignIn(profileId);
  const pending = readPending(profileId);
  return {
    signedIn: Boolean(signIn),
    host: signIn?.host,
    signedInAt: signIn?.signedInAt,
    expiresAt: signIn?.tokens.expiresAt,
    renewable: Boolean(signIn?.tokens.refreshToken),
    pending: pending
      ? {
          authorizeUrl: pending.authorizeUrl,
          startedAt: pending.startedAt,
          redirectUri: pending.redirectUri,
        }
      : undefined,
    store: storePath(),
  };
}

/**
 * The loopback address the sign-in comes back to.
 *
 * The authorization server takes nothing but an `http` loopback callback, so
 * this is a loopback URL even when the hub is being viewed through a proxy. On
 * the machine running the hub the browser finishes the round trip by itself;
 * from another machine the address bar is where the code lands and the person
 * pastes it back, which is why `completeSignIn` also takes a pasted address.
 */
export function loopbackRedirect(port: number | string): string {
  return `http://127.0.0.1:${port}/api/hub/oauth/callback`;
}

/**
 * The loopback port to register the callback on.
 *
 * When the hub is being viewed on the machine it runs on, that is the port in
 * the address bar and the browser can finish the round trip. When it is being
 * viewed through a proxy, the address bar says nothing about this machine, so
 * the port the hub actually serves on is used: the code comes back by hand
 * either way, and the callback has to match what was registered.
 */
export function hubPort(requestUrl?: string): string {
  if (requestUrl) {
    try {
      const url = new URL(requestUrl);
      if (url.port && isLoopbackHost(url.hostname)) return url.port;
    } catch {
      /* fall through to the environment */
    }
  }
  return process.env.PORT ?? "4398";
}

export interface StartSignInOptions {
  profileId: string;
  host: string;
  redirectUri: string;
  fetchImpl?: FetchLike;
}

export interface StartedSignIn {
  authorizeUrl: string;
  redirectUri: string;
  /** True when the browser doing the sign-in can finish the round trip itself. */
  loopbackReachable: boolean;
  server: McpAuthServer;
}

/**
 * Registers a client for this connection and hands back the page to open.
 *
 * Registration is per callback, so it is redone whenever the port changes; the
 * client id is a public value with no secret behind it.
 */
export async function startSignIn(options: StartSignInOptions): Promise<StartedSignIn> {
  const { profileId, host, redirectUri } = options;
  const fetchImpl = options.fetchImpl ?? fetch;
  const server = await discoverMcpAuth(host, fetchImpl);
  const clientId = await registerLoopbackClient(server, redirectUri, fetchImpl);
  const pkce = createPkce();
  const state = crypto.randomBytes(16).toString("hex");
  const authorizeUrl = buildAuthorizeUrl(server, {
    clientId,
    redirectUri,
    challenge: pkce.challenge,
    state,
  });

  const store = read();
  store.pending = {
    ...(store.pending ?? {}),
    [profileId]: {
      host,
      clientId,
      redirectUri,
      verifier: pkce.verifier,
      state,
      startedAt: new Date().toISOString(),
      authorizeUrl,
    },
  };
  write(store);

  return {
    authorizeUrl,
    redirectUri,
    loopbackReachable: isLoopbackHost(new URL(redirectUri).hostname),
    server,
  };
}

/**
 * Finishes a sign-in from the callback, whether the browser delivered it or the
 * person pasted the address they landed on.
 */
export async function completeSignIn(
  profileId: string,
  input: string,
  fetchImpl: FetchLike = fetch,
): Promise<StoredSignIn> {
  const pending = readPending(profileId);
  if (!pending) {
    throw new OAuthError(
      "There is no sign-in waiting for this connection.",
      "Start the sign-in again: a code is good for one use and only for the sign-in that asked for it.",
    );
  }

  const parsed = parseCallback(input);
  if (parsed.error || !parsed.code) {
    throw new OAuthError(parsed.error ?? "No sign-in code was found.");
  }
  if (parsed.state && parsed.state !== pending.state) {
    throw new OAuthError(
      "That code belongs to a different sign-in.",
      "Start the sign-in again and use the address from that attempt.",
    );
  }

  const server = await discoverMcpAuth(pending.host, fetchImpl);
  const tokens = await exchangeCode(
    server,
    {
      code: parsed.code,
      clientId: pending.clientId,
      redirectUri: pending.redirectUri,
      verifier: pending.verifier,
    },
    fetchImpl,
  );

  const signIn: StoredSignIn = {
    host: pending.host,
    clientId: pending.clientId,
    redirectUri: pending.redirectUri,
    tokens,
    signedInAt: new Date().toISOString(),
  };
  saveSignIn(profileId, signIn);
  return signIn;
}

/** The pending sign-in whose `state` matches, for the loopback callback route. */
export function pendingByState(state: string): { profileId: string; pending: PendingSignIn } | undefined {
  const pending = read().pending ?? {};
  for (const [profileId, entry] of Object.entries(pending)) {
    if (entry.state === state) return { profileId, pending: entry };
  }
  return undefined;
}

/**
 * A usable access token for a connection, renewed when it has lapsed.
 *
 * This is what makes "connect once" true: the refresh token is spent here, not
 * by a person.
 */
export async function accessTokenFor(
  profileId: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ token: string; host: string; endpoint: string }> {
  const signIn = readSignIn(profileId);
  if (!signIn) {
    throw new OAuthError(
      "This connection has not been signed in yet.",
      "Open the connection and choose Sign in with OutSystems.",
    );
  }

  if (tokenIsFresh(signIn.tokens)) {
    return {
      token: signIn.tokens.accessToken,
      host: signIn.host,
      endpoint: mcpEndpoint(signIn.host),
    };
  }

  if (!signIn.tokens.refreshToken) {
    throw new OAuthError(
      "This connection's token has expired and the tenant gave no refresh token.",
      "Sign in again to renew it.",
    );
  }

  const server = await discoverMcpAuth(signIn.host, fetchImpl);
  const tokens = await refreshTokens(
    server,
    { refreshToken: signIn.tokens.refreshToken, clientId: signIn.clientId },
    fetchImpl,
  );
  saveSignIn(profileId, { ...signIn, tokens });
  return { token: tokens.accessToken, host: signIn.host, endpoint: mcpEndpoint(signIn.host) };
}

export function markUsed(profileId: string): void {
  const signIn = readSignIn(profileId);
  if (!signIn) return;
  saveSignIn(profileId, { ...signIn, lastUsedAt: new Date().toISOString() });
}

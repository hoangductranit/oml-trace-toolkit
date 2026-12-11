import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildAuthorizeUrl,
  createPkce,
  discoverMcpAuth,
  exchangeCode,
  isLoopbackHost,
  mcpEndpoint,
  parseCallback,
  refreshTokens,
  registerLoopbackClient,
  tokenIsFresh,
  type McpAuthServer,
} from "@/lib/trace-hub/connectors/oauth";
import { McpSession, parseRpcBody, pickTool, rowsOf } from "@/lib/trace-hub/connectors/mcp-client";

/**
 * A tenant, stood up as a fetch stub.
 *
 * Nothing here touches the network: the sign-in, the token renewal and the MCP
 * reads all run against this, so the flow is tested rather than described.
 */
const HOST = "fake.outsystems.dev";
const REDIRECT = "http://127.0.0.1:4398/api/hub/oauth/callback";

interface TenantState {
  codes: Map<string, { challenge: string; clientId: string }>;
  refreshTokens: Set<string>;
  accessTokens: Set<string>;
  registrations: number;
  rotateRefresh: boolean;
  tools: { name: string; description?: string }[];
  toolCalls: { name: string; args: Record<string, unknown> }[];
  apps: Record<string, unknown>[];
  rowsFor: Record<string, Record<string, unknown>[]>;
  sse: boolean;
}

function tenant(overrides: Partial<TenantState> = {}) {
  const state: TenantState = {
    codes: new Map(),
    refreshTokens: new Set(),
    accessTokens: new Set(),
    registrations: 0,
    rotateRefresh: false,
    tools: [
      { name: "app_search", description: "List and search applications" },
      { name: "context_entities", description: "Entities visible to an app" },
      { name: "context_screens", description: "Screens of an app" },
      { name: "context_actions", description: "Actions of an app" },
      { name: "context_structures", description: "Structures" },
      { name: "context_roles", description: "Roles" },
      { name: "app_refs", description: "References of an app" },
    ],
    toolCalls: [],
    apps: [{ name: "ClaimsPortal", key: "app-1", type: "App" }],
    rowsFor: {},
    sse: false,
    ...overrides,
  };

  const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", ...headers },
    });

  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input.toString());
    const body = typeof init?.body === "string" ? init.body : "";

    if (url.pathname === "/.well-known/oauth-authorization-server/mcp") {
      return json({
        issuer: `https://${HOST}/mcp`,
        authorization_endpoint: `https://${HOST}/mcp/authorize`,
        token_endpoint: `https://${HOST}/mcp/token`,
        registration_endpoint: `https://${HOST}/mcp/register`,
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
      });
    }

    if (url.pathname === "/mcp/register") {
      const payload = JSON.parse(body) as { redirect_uris: string[] };
      state.registrations += 1;
      return json({
        client_id: `client-${state.registrations}`,
        redirect_uris: payload.redirect_uris,
        token_endpoint_auth_method: "none",
      });
    }

    if (url.pathname === "/mcp/token") {
      const form = new URLSearchParams(body);
      if (form.get("grant_type") === "authorization_code") {
        const issued = state.codes.get(form.get("code") ?? "");
        if (!issued) return json({ error: "invalid_grant" }, 400);
        const verifier = form.get("code_verifier") ?? "";
        const challenge = crypto
          .createHash("sha256")
          .update(verifier)
          .digest("base64url");
        if (challenge !== issued.challenge) return json({ error: "invalid_grant", error_description: "PKCE mismatch" }, 400);
        state.codes.delete(form.get("code") ?? "");
        const access = `access-${crypto.randomUUID()}`;
        const refresh = `refresh-${crypto.randomUUID()}`;
        state.accessTokens.add(access);
        state.refreshTokens.add(refresh);
        return json({ access_token: access, refresh_token: refresh, expires_in: 300, token_type: "Bearer" });
      }
      if (form.get("grant_type") === "refresh_token") {
        if (!state.refreshTokens.has(form.get("refresh_token") ?? "")) {
          return json({ error: "invalid_grant" }, 400);
        }
        const access = `access-${crypto.randomUUID()}`;
        state.accessTokens.add(access);
        return json({
          access_token: access,
          expires_in: 300,
          token_type: "Bearer",
          ...(state.rotateRefresh ? { refresh_token: "refresh-rotated" } : {}),
        });
      }
      return json({ error: "unsupported_grant_type" }, 400);
    }

    if (url.pathname === "/mcp") {
      const token = (init?.headers as Record<string, string>)?.authorization?.replace("Bearer ", "");
      if (!token || !state.accessTokens.has(token)) return new Response("unauthorized", { status: 401 });
      const rpc = JSON.parse(body) as { id?: number; method: string; params?: Record<string, unknown> };
      const reply = (result: unknown) => {
        const payload = { jsonrpc: "2.0", id: rpc.id, result };
        if (state.sse) {
          return new Response(`event: message\ndata: ${JSON.stringify(payload)}\n\n`, {
            headers: { "content-type": "text/event-stream", "mcp-session-id": "sess-1" },
          });
        }
        return json(payload, 200, { "mcp-session-id": "sess-1" });
      };

      if (rpc.method === "initialize") {
        return reply({ protocolVersion: "2025-06-18", serverInfo: { name: "outsystems-mcp", version: "1.0" } });
      }
      if (rpc.method === "notifications/initialized") return new Response("", { status: 202 });
      if (rpc.method === "tools/list") return reply({ tools: state.tools });
      if (rpc.method === "tools/call") {
        const name = rpc.params?.name as string;
        const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;
        state.toolCalls.push({ name, args });
        const rows = name === "app_search" ? state.apps : (state.rowsFor[name] ?? []);
        return reply({ content: [{ type: "text", text: JSON.stringify({ items: rows }) }] });
      }
      return reply({});
    }

    return new Response("not found", { status: 404 });
  }) as typeof fetch;

  /** Stands in for the person signing in: approves and hands back a code. */
  function approve(authorizeUrl: string): string {
    const params = new URL(authorizeUrl).searchParams;
    const code = `code-${crypto.randomUUID()}`;
    state.codes.set(code, {
      challenge: params.get("code_challenge") ?? "",
      clientId: params.get("client_id") ?? "",
    });
    return `${params.get("redirect_uri")}?code=${code}&state=${params.get("state")}`;
  }

  return { state, fetchImpl, approve };
}

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "hub-signin-"));
  process.env.TRACE_HUB_DIR = dir;
});

afterEach(() => {
  delete process.env.TRACE_HUB_DIR;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("finding the way in", () => {
  it("discovers the authorization server scoped to the MCP endpoint", async () => {
    const { fetchImpl } = tenant();
    const server = await discoverMcpAuth(HOST, fetchImpl);
    expect(server.resource).toBe(mcpEndpoint(HOST));
    expect(server.authorizationEndpoint).toContain("/mcp/authorize");
    expect(server.registrationEndpoint).toContain("/mcp/register");
    expect(server.codeChallengeMethods).toContain("S256");
  });

  it("says so plainly when a host publishes no authorization server", async () => {
    const nothing = (async () => new Response("no", { status: 404 })) as typeof fetch;
    await expect(discoverMcpAuth(HOST, nothing)).rejects.toThrow(/did not publish an OAuth/);
  });

  it("registers the hub with no secret at all", async () => {
    const { fetchImpl } = tenant();
    const server = await discoverMcpAuth(HOST, fetchImpl);
    await expect(registerLoopbackClient(server, REDIRECT, fetchImpl)).resolves.toBe("client-1");
  });

  it("refuses to register a callback that is not loopback", async () => {
    const { fetchImpl } = tenant();
    const server = await discoverMcpAuth(HOST, fetchImpl);
    await expect(
      registerLoopbackClient(server, "https://hub.example.com/cb", fetchImpl),
    ).rejects.toThrow(/loopback/);
    expect(isLoopbackHost("127.0.0.1")).toBe(true);
    expect(isLoopbackHost("hub.example.com")).toBe(false);
  });
});

describe("the sign-in itself", () => {
  const server: McpAuthServer = {
    resource: mcpEndpoint(HOST),
    issuer: `https://${HOST}/mcp`,
    authorizationEndpoint: `https://${HOST}/mcp/authorize`,
    tokenEndpoint: `https://${HOST}/mcp/token`,
    registrationEndpoint: `https://${HOST}/mcp/register`,
    codeChallengeMethods: ["S256"],
  };

  it("proves possession of the verifier with S256", () => {
    const pkce = createPkce();
    expect(crypto.createHash("sha256").update(pkce.verifier).digest("base64url")).toBe(pkce.challenge);
    expect(pkce.challenge).not.toContain("=");
  });

  it("asks for a code against the tenant's own login", () => {
    const url = new URL(
      buildAuthorizeUrl(server, {
        clientId: "client-1",
        redirectUri: REDIRECT,
        challenge: "chal",
        state: "st",
      }),
    );
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toBe(REDIRECT);
    expect(url.searchParams.get("resource")).toBe(mcpEndpoint(HOST));
  });

  it("trades a code for a token, and a wrong verifier for nothing", async () => {
    const { fetchImpl, approve } = tenant();
    const pkce = createPkce();
    const callback = approve(
      buildAuthorizeUrl(server, {
        clientId: "client-1",
        redirectUri: REDIRECT,
        challenge: pkce.challenge,
        state: "st",
      }),
    );
    const code = new URL(callback).searchParams.get("code")!;

    await expect(
      exchangeCode(server, { code, clientId: "client-1", redirectUri: REDIRECT, verifier: "wrong" }, fetchImpl),
    ).rejects.toThrow(/PKCE mismatch|Trading the sign-in code/);

    const second = approve(
      buildAuthorizeUrl(server, {
        clientId: "client-1",
        redirectUri: REDIRECT,
        challenge: pkce.challenge,
        state: "st",
      }),
    );
    const tokens = await exchangeCode(
      server,
      {
        code: new URL(second).searchParams.get("code")!,
        clientId: "client-1",
        redirectUri: REDIRECT,
        verifier: pkce.verifier,
      },
      fetchImpl,
    );
    expect(tokens.accessToken).toMatch(/^access-/);
    expect(tokens.refreshToken).toMatch(/^refresh-/);
    expect(tokenIsFresh(tokens)).toBe(true);
  });

  it("keeps the refresh token the tenant does not rotate", async () => {
    const harness = tenant();
    harness.state.refreshTokens.add("refresh-kept");
    const renewed = await refreshTokens(
      server,
      { refreshToken: "refresh-kept", clientId: "client-1" },
      harness.fetchImpl,
    );
    expect(renewed.refreshToken).toBe("refresh-kept");

    harness.state.rotateRefresh = true;
    const rotated = await refreshTokens(
      server,
      { refreshToken: "refresh-kept", clientId: "client-1" },
      harness.fetchImpl,
    );
    expect(rotated.refreshToken).toBe("refresh-rotated");
  });

  it("takes the code out of a full address, a query, or a bare code", () => {
    expect(parseCallback(`${REDIRECT}?code=abc&state=st`)).toEqual({ code: "abc", state: "st" });
    expect(parseCallback("code=abc&state=st").code).toBe("abc");
    expect(parseCallback("  abc-123  ").code).toBe("abc-123");
    expect(parseCallback(`${REDIRECT}?error=access_denied&error_description=Nope`).error).toBe("Nope");
    expect(parseCallback("").error).toBeTruthy();
    expect(parseCallback("not a code at all").error).toBeTruthy();
  });

  it("signs in once and renews itself after that", async () => {
    const { fetchImpl, approve, state } = tenant();
    const store = await import("@/lib/trace-hub/connectors/oauth-store");

    const started = await store.startSignIn({
      profileId: "odc-mcp-1",
      host: HOST,
      redirectUri: REDIRECT,
      fetchImpl,
    });
    expect(store.signInStatus("odc-mcp-1").signedIn).toBe(false);
    expect(store.signInStatus("odc-mcp-1").pending?.authorizeUrl).toBe(started.authorizeUrl);

    await store.completeSignIn("odc-mcp-1", approve(started.authorizeUrl), fetchImpl);
    const status = store.signInStatus("odc-mcp-1");
    expect(status.signedIn).toBe(true);
    expect(status.host).toBe(HOST);
    expect(status.renewable).toBe(true);
    expect(status.pending).toBeUndefined();

    // The access token lapses; the refresh token is spent by the hub, not a person.
    const before = store.readSignIn("odc-mcp-1")!;
    fs.writeFileSync(
      path.join(dir, "oauth.json"),
      JSON.stringify({
        signedIn: {
          "odc-mcp-1": { ...before, tokens: { ...before.tokens, expiresAt: Date.now() - 1000 } },
        },
      }),
    );
    const renewed = await store.accessTokenFor("odc-mcp-1", fetchImpl);
    expect(state.accessTokens.has(renewed.token)).toBe(true);
    expect(renewed.endpoint).toBe(mcpEndpoint(HOST));
  });

  it("writes the tokens owner-only, outside the repository", async () => {
    const { fetchImpl, approve } = tenant();
    const store = await import("@/lib/trace-hub/connectors/oauth-store");
    const started = await store.startSignIn({
      profileId: "p",
      host: HOST,
      redirectUri: REDIRECT,
      fetchImpl,
    });
    await store.completeSignIn("p", approve(started.authorizeUrl), fetchImpl);
    const file = store.signInLocation();
    expect(file.startsWith(dir)).toBe(true);
    if (process.platform !== "win32") {
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    }
  });

  it("refuses a code from a different sign-in, and signs out cleanly", async () => {
    const { fetchImpl, approve } = tenant();
    const store = await import("@/lib/trace-hub/connectors/oauth-store");
    const started = await store.startSignIn({
      profileId: "p",
      host: HOST,
      redirectUri: REDIRECT,
      fetchImpl,
    });
    const callback = approve(started.authorizeUrl).replace(/state=[^&]+/, "state=someone-else");
    await expect(store.completeSignIn("p", callback, fetchImpl)).rejects.toThrow(/different sign-in/);

    await store.completeSignIn("p", approve(started.authorizeUrl), fetchImpl);
    store.forgetSignIn("p");
    expect(store.signInStatus("p").signedIn).toBe(false);
    await expect(store.accessTokenFor("p", fetchImpl)).rejects.toThrow(/not been signed in/);
  });
});

describe("reading the tenant over MCP", () => {
  it("reads both framings the transport may answer with", () => {
    const payload = { jsonrpc: "2.0", id: 1, result: { ok: true } };
    expect(parseRpcBody("application/json", JSON.stringify(payload))).toHaveLength(1);
    expect(
      parseRpcBody("text/event-stream", `: keep-alive\nevent: message\ndata: ${JSON.stringify(payload)}\n\n`),
    ).toHaveLength(1);
  });

  it("picks a tool out of the live catalog instead of hardcoding one", () => {
    const tools = [
      { name: "context_entities", description: "Entities" },
      { name: "mentor_prompt", description: "Edit an app" },
    ];
    expect(pickTool(tools, { name: /context.*entit/i })?.name).toBe("context_entities");
    expect(pickTool(tools, { name: /nothing/, describes: /nothing/ })).toBeUndefined();
  });

  it("finds rows whatever envelope a tool used", () => {
    expect(rowsOf({ items: [{ a: 1 }] }, ["items"])).toHaveLength(1);
    expect(rowsOf([{ a: 1 }, { b: 2 }], ["items"])).toHaveLength(2);
    expect(rowsOf("plain text", ["items"])).toEqual([]);
  });

  it("says the token was refused rather than retrying forever", async () => {
    const { fetchImpl } = tenant();
    const session = new McpSession({ endpoint: mcpEndpoint(HOST), token: "stale", fetchImpl });
    await expect(session.listTools()).rejects.toThrow(/refused the token/);
  });

  it("reads a tenant's apps and their elements with no AI and no secret", async () => {
    const harness = tenant({
      apps: [
        { name: "ClaimsPortal", key: "app-1", type: "App" },
        { name: "ClaimAgent", key: "app-2", type: "AgentApp" },
      ],
      rowsFor: {
        context_entities: [
          {
            name: "Claim",
            isPublic: true,
            attributes: [{ name: "Id", dataType: "Long Integer", isIdentifier: true }],
          },
          { name: "Country", isReferenced: true, producerAssetName: "RefData" },
        ],
        context_screens: [{ name: "ClaimList", kind: "Screen", roles: ["Adjuster"] }],
        context_actions: [{ name: "SaveClaim", kind: "Server", isPublic: true }],
        context_roles: [{ name: "Adjuster" }],
      },
    });
    const store = await import("@/lib/trace-hub/connectors/oauth-store");
    const started = await store.startSignIn({
      profileId: "odc-mcp-1",
      host: HOST,
      redirectUri: REDIRECT,
      fetchImpl: harness.fetchImpl,
    });
    await store.completeSignIn("odc-mcp-1", harness.approve(started.authorizeUrl), harness.fetchImpl);

    const { odcMcpConnector } = await import("@/lib/trace-hub/connectors/odc-mcp");
    expect(odcMcpConnector.requiredSecrets).toEqual([]);
    expect(odcMcpConnector.signIn?.steps.length).toBeGreaterThan(0);

    const result = await odcMcpConnector.fetchPortfolio(
      {
        id: "odc-mcp-1",
        kind: "odc-mcp",
        label: HOST,
        platform: "ODC",
        portfolioId: "odc",
        host: HOST,
        createdAt: new Date().toISOString(),
      },
      { secret: () => undefined, fetchImpl: harness.fetchImpl },
    );

    const [portal, agent] = result.portfolio.modules;
    expect(result.portfolio.modules.map((mod) => mod.name)).toEqual(["ClaimsPortal", "ClaimAgent"]);
    expect(portal.kind).toBe("ODCApp");
    expect(agent.kind).toBe("ODCAgenticApp");
    expect(portal.sourceKind).toBe("odc-mcp");

    // Owned rows become the module's own model; an inherited row becomes a
    // reference to the app that produces it, not a duplicate entity.
    expect(portal.entities.map((entity) => entity.name)).toEqual(["Claim"]);
    expect(portal.entities[0].attributes[0]).toMatchObject({ name: "Id", isIdentifier: true });
    expect(portal.dependencies.map((dep) => dep.module)).toContain("RefData");
    expect(portal.screens[0]).toMatchObject({ name: "ClaimList", roles: ["Adjuster"], anonymous: false });
    expect(portal.actions[0]).toMatchObject({ name: "SaveClaim", kind: "Server", isPublic: true });
    expect(portal.roles.map((role) => role.name)).toEqual(["Adjuster"]);

    // What these lookups cannot give is recorded, so no rule assumes a flow.
    expect(portal.extractionGaps[0].area).toContain("action flows");
    expect(portal.actions[0].nodes).toEqual([]);

    // Inherited rows are asked for explicitly, and no editing tool is ever called.
    expect(harness.state.toolCalls.every((call) => !call.name.startsWith("mentor"))).toBe(true);
    expect(
      harness.state.toolCalls
        .filter((call) => call.name.startsWith("context"))
        .every((call) => call.args.owned_only === false),
    ).toBe(true);
    expect(result.notes.join(" ")).toContain("No key or secret was used.");
  });

  it("works the same when the tenant answers over an event stream", async () => {
    const harness = tenant({ sse: true });
    const store = await import("@/lib/trace-hub/connectors/oauth-store");
    const started = await store.startSignIn({
      profileId: "p",
      host: HOST,
      redirectUri: REDIRECT,
      fetchImpl: harness.fetchImpl,
    });
    await store.completeSignIn("p", harness.approve(started.authorizeUrl), harness.fetchImpl);
    const { token } = await store.accessTokenFor("p", harness.fetchImpl);
    const session = new McpSession({ endpoint: mcpEndpoint(HOST), token, fetchImpl: harness.fetchImpl });
    expect((await session.listTools()).length).toBeGreaterThan(0);
  });
});

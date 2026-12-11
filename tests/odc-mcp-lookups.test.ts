import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { argsFor, describeShape, rowsOf, type McpTool } from "@/lib/trace-hub/connectors/mcp-client";
import { odcMcpConnector, describeCatalog } from "@/lib/trace-hub/connectors/odc-mcp";
import type { ConnectionProfile, ConnectorContext } from "@/lib/trace-hub/connectors/types";

/**
 * Reading an ODC app through a tenant's own MCP catalog.
 *
 * Tool names and parameters are the tenant's to choose, so these fake tenants
 * are the shapes a real one takes: one typed tool per element kind, a single
 * lookup that takes the kind as an argument, and an envelope that nests its
 * rows. A module that comes back empty has to say which call produced it.
 */
let dir: string;

const profile: ConnectionProfile = {
  id: "mcp-1",
  label: "Fake tenant",
  platform: "ODC",
  kind: "odc-mcp",
  portfolioId: "mcp-1",
  host: "fake.outsystems.dev",
  createdAt: new Date().toISOString(),
};

const APPS = [
  { name: "KidStart", key: "k1", type: "App" },
  { name: "KidStartCore", key: "k2", type: "Library" },
];

const SCREENS = [
  { name: "Enrol", kind: "Screen", flow: "MainFlow", roles: ["Registrar"] },
  { name: "ChildCard", kind: "Block" },
];

const ENTITIES = [{ name: "Child", isPublic: true, attributes: [{ name: "Id", dataType: "Long Integer" }] }];

/** Every tools/call the hub made, with its arguments. */
let made: { name: string; args: Record<string, unknown> }[];

type Catalog = { tools: McpTool[]; answer: (name: string, args: Record<string, unknown>) => unknown };

/** An MCP endpoint over fetch, so no network and no sign-in flow is needed. */
function transport(catalog: Catalog) {
  return async (_url: string, init?: RequestInit): Promise<Response> => {
    const body = JSON.parse(String(init?.body ?? "{}")) as {
      id?: number;
      method: string;
      params?: { name?: string; arguments?: Record<string, unknown> };
    };
    const reply = (result: unknown) =>
      new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });

    if (body.method === "initialize") return reply({ serverInfo: { name: "fake-tenant" } });
    if (body.method === "notifications/initialized") return new Response("", { status: 202 });
    if (body.method === "tools/list") return reply({ tools: catalog.tools });
    if (body.method === "tools/call") {
      const name = body.params?.name ?? "";
      const args = body.params?.arguments ?? {};
      made.push({ name, args });
      const answer = catalog.answer(name, args);
      return reply({ content: [{ type: "text", text: JSON.stringify(answer) }] });
    }
    return reply({});
  };
}

function ctxWith(catalog: Catalog): ConnectorContext {
  return {
    secret: () => undefined,
    fetchImpl: transport(catalog) as unknown as ConnectorContext["fetchImpl"],
  };
}

/** A tenant with one typed lookup per element kind, keyed by the app name. */
const typedTenant: Catalog = {
  tools: [
    { name: "app_list", description: "List applications", inputSchema: { type: "object", properties: {} } },
    {
      name: "context_screens",
      description: "Screens of an app",
      inputSchema: { type: "object", properties: { app: { type: "string" }, owned_only: { type: "boolean" } } },
    },
    {
      name: "context_entities",
      description: "Entities of an app",
      inputSchema: { type: "object", properties: { app: { type: "string" }, owned_only: { type: "boolean" } } },
    },
    {
      name: "app_refs",
      description: "References of an app",
      inputSchema: { type: "object", properties: { app: { type: "string" } } },
    },
  ],
  answer(name, args) {
    if (name === "app_list") return { apps: APPS };
    if (name === "context_screens") return { screens: args.app === "KidStart" ? SCREENS : [] };
    if (name === "context_entities") return { entities: args.app === "KidStart" ? ENTITIES : [] };
    if (name === "app_refs") return { references: [{ name: "KidStartCore" }] };
    return {};
  },
};

/** A tenant with one lookup that takes the element kind, keyed by asset key. */
const genericTenant: Catalog = {
  tools: [
    { name: "app_list", description: "List applications", inputSchema: { type: "object", properties: {} } },
    {
      name: "context",
      description: "Typed lookups over a tenant's elements",
      inputSchema: {
        type: "object",
        properties: {
          app_key: { type: "string" },
          element_type: { type: "string", enum: ["entity", "screen", "action", "structure", "role"] },
          limit: { type: "number" },
        },
      },
    },
  ],
  answer(name, args) {
    if (name === "app_list") return { apps: APPS };
    if (name === "context" && args.element_type === "screen") {
      // Nested under an envelope with a paging block beside it.
      return { data: { screens: args.app_key === "k1" ? SCREENS : [] }, paging: { total: 2 } };
    }
    if (name === "context" && args.element_type === "entity") return { data: { entities: ENTITIES } };
    return { data: {} };
  },
};

/** A tenant that offers the app list and nothing else. */
const bareTenant: Catalog = {
  tools: [{ name: "app_list", description: "List applications", inputSchema: { type: "object", properties: {} } }],
  answer: () => ({ apps: APPS }),
};

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-lookups-"));
  process.env.TRACE_HUB_DIR = dir;
  made = [];
  fs.writeFileSync(
    path.join(dir, "oauth.json"),
    JSON.stringify({
      signedIn: {
        "mcp-1": {
          host: "fake.outsystems.dev",
          clientId: "test",
          redirectUri: "http://127.0.0.1:1/cb",
          tokens: { accessToken: "t", tokenType: "Bearer", expiresAt: Date.now() + 3_600_000 },
          signedInAt: new Date().toISOString(),
        },
      },
    }),
  );
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  delete process.env.TRACE_HUB_DIR;
});

describe("rows out of whatever envelope a tenant uses", () => {
  it("finds rows nested beside a paging block", () => {
    const rows = rowsOf({ data: { screens: SCREENS }, paging: { total: 2 } }, ["screens"]);
    expect(rows.map((r) => r.name)).toEqual(["Enrol", "ChildCard"]);
  });

  it("counts an envelope with no rows in it as none, not as one row", () => {
    expect(rowsOf({ total: 0, nextCursor: null }, ["screens"])).toEqual([]);
  });

  it("says what a result looked like, for a note worth reading", () => {
    expect(describeShape({ data: {}, paging: {} })).toBe("an object with keys data, paging");
    expect(describeShape(undefined)).toBe("nothing");
  });
});

describe("arguments come from the tool's own schema", () => {
  it("sends the key where the schema wants a key", () => {
    const args = argsFor(genericTenant.tools[1], { app: "KidStart", appKey: "k1", type: "screen", limit: 500 });
    expect(args).toEqual({ app_key: "k1", element_type: "screen", limit: 500 });
  });

  it("does not send a parameter the schema never declared", () => {
    const args = argsFor(typedTenant.tools[3], { app: "KidStart", ownedOnly: false, limit: 500 });
    expect(args).toEqual({ app: "KidStart" });
  });
});

describe("reading an app", () => {
  it("reads screens and entities from typed lookups", async () => {
    const result = await odcMcpConnector.fetchPortfolio(profile, {
      ...ctxWith(typedTenant),
      include: ["KidStart"],
    });
    const read = result.portfolio.modules.find((m) => m.name === "KidStart");
    expect(read?.screens.map((s) => s.name)).toEqual(["Enrol", "ChildCard"]);
    expect(read?.entities.map((e) => e.name)).toEqual(["Child"]);
    expect(read?.dependencies.map((d) => d.module)).toEqual(["KidStartCore"]);
  });

  it("reads them from a single lookup that takes the element kind", async () => {
    const result = await odcMcpConnector.fetchPortfolio(profile, {
      ...ctxWith(genericTenant),
      include: ["KidStart"],
    });
    const read = result.portfolio.modules.find((m) => m.name === "KidStart");
    expect(read?.screens.map((s) => s.name)).toEqual(["Enrol", "ChildCard"]);
    expect(made.filter((call) => call.name === "context").map((call) => call.args.element_type)).toContain(
      "screen",
    );
  });

  it("names the call behind an empty part instead of presenting it as fact", async () => {
    const result = await odcMcpConnector.fetchPortfolio(profile, {
      ...ctxWith(typedTenant),
      include: ["KidStartCore"],
    });
    expect(result.warnings.join("\n")).toMatch(/KidStartCore: no screens\. context_screens\(app=KidStartCore/);
  });

  it("says plainly when nothing told it what an app references", async () => {
    const result = await odcMcpConnector.fetchPortfolio(profile, {
      ...ctxWith(bareTenant),
      include: ["KidStart"],
    });
    expect(result.warnings.join("\n")).toMatch(/no library or related app was pulled in/);
    expect(result.warnings.join("\n")).toMatch(/no lookup for: entities, screens/);
    expect(result.portfolio.modules[0]?.screens).toEqual([]);
  });
});

describe("the catalog, when a sync comes back thin", () => {
  it("reports which lookup was matched to what, and what is missing", async () => {
    const catalog = await describeCatalog(profile, ctxWith(typedTenant));
    expect(catalog.matched.screens).toBe("context_screens");
    expect(catalog.missing).toEqual(["actions", "structures", "roles"]);
    expect(catalog.tools.find((t) => t.name === "context_screens")?.parameters).toEqual([
      "app",
      "owned_only",
    ]);
  });

  it("shows a generic lookup with the kind it is asked for", async () => {
    const catalog = await describeCatalog(profile, ctxWith(genericTenant));
    expect(catalog.matched.screens).toBe("context (type=screen)");
    // A generic lookup covers the element kinds, not the reference graph.
    expect(catalog.missing).toEqual(["refs"]);
  });
});

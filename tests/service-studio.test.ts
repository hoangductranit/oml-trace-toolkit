import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { serviceStudioConnector, describeStudio } from "@/lib/trace-hub/connectors/service-studio";
import { readStudioToken } from "@/lib/trace-hub/connectors/studio-token";
import type { ConnectionProfile, ConnectorContext } from "@/lib/trace-hub/connectors/types";

/**
 * Reading the module open in Service Studio.
 *
 * The stand-in here is a real HTTP server speaking the contract Studio's
 * in-process MCP server speaks, because that contract is the whole problem: SSE
 * framing, a session token the developer approves, arguments wrapped in `input`,
 * and a module named by its tab. A mock that accepted anything would prove
 * nothing — this one refuses every call the old reader made.
 */

let dir: string;
let server: http.Server;
let endpoint: string;

/** What the stand-in was asked, in order. */
let calls: { name: string; args: Record<string, unknown> }[];
/** How many times the developer was asked to approve the hub. */
let approvals: number;
/** Tokens the stand-in has stopped accepting, to age one out mid-sync. */
let revoked: Set<string>;
/** Tools left out of the catalog, to stand in for an older Studio. */
let withheld: Set<string>;

const OPEN_MODULES = {
  modules: [
    {
      key: "mod-cs",
      tabId: "tab-2",
      name: "TestMobile_CS",
      moduleType: "Service",
      version: "1.3",
      isOpen: true,
      isSelected: true,
    },
    {
      key: "mod-ui",
      tabId: "tab-1",
      name: "TestMobile",
      moduleType: "Reactive",
      version: "1.3",
      isOpen: true,
      isSelected: false,
    },
  ],
};

const SCRIPT_CODE = `var script = eSpace.CreateScript("Helpers");
script.Code = @"function formatName(first, last) { return first + ' ' + last; }
window.addEventListener('resize', function () { console.log('resized'); });";`;

const THEME_CODE = `var theme = eSpace.CreateTheme("TestMobileTheme");
theme.StyleSheet = @".card { padding: 16px; box-shadow: 0 2px 4px rgba(0,0,0,.2); }
.card--wide { width: 100% !important; }";`;

/** The stand-in's answer for one tool call, after the contract checks pass. */
function answer(name: string, args: Record<string, unknown>): unknown {
  const input = (args.input ?? {}) as Record<string, unknown>;
  const query = String(input.query ?? "");

  switch (name) {
    case "listOpenModules":
      return OPEN_MODULES;
    case "searchApps":
      return { environment: "Development", apps: [], hasMore: false };
    case "runQuery":
      // The richest shape names a field this schema does not have, exactly as a
      // real one does, so the reader has to fall back.
      if (query.includes("ExposeReadOnly")) {
        throw new Error("Schema is not configured correctly to fetch field 'ExposeReadOnly'");
      }
      if (query.includes("Entities")) {
        if (input.eSpaceName === "tab-1") return { Entities: [] };
        return {
          Entities: [
            { Name: "Student", Public: true, Attributes: [{ Name: "Id", DataType: "Long Integer" }, { Name: "Name", DataType: "Text" }] },
            { Name: "Enrolment", Public: false, Attributes: [{ Name: "StudentId", DataType: "Long Integer" }] },
          ],
        };
      }
      if (query.includes("Structures")) return { Structures: [{ Name: "StudentSummary", Public: true }] };
      if (query.includes("References")) return { References: [{ Name: "TestMobile_IS" }] };
      return {};
    case "getDataModel":
      return 'var e = eSpace.CreateEntity("Course");\ne.ExposeReadOnly = true;';
    case "getActionNames":
      if (input.objectType === "server") {
        return JSON.stringify([
          { Name: "StudentCreate", Description: "Creates a student", IsReferenced: false },
          { Name: "StudentDelete", IsReferenced: false },
          { Name: "ListAppend", IsReferenced: true },
        ]);
      }
      return JSON.stringify([]);
    case "getScreenNames":
      return JSON.stringify(["Dashboard", "StudentDetail"]);
    case "getWebBlockNames":
      return JSON.stringify(["StudentCard"]);
    case "getRoleNames":
      return JSON.stringify(["Anonymous", "Registered"]);
    case "getScriptNames":
      return JSON.stringify(["Helpers"]);
    case "getScript":
      return SCRIPT_CODE;
    case "getThemeNames":
      return JSON.stringify(["TestMobileTheme"]);
    case "getTheme":
      return THEME_CODE;
    case "getSettings":
      return 'var p = eSpace.CreateSiteProperty("ApiTimeout");';
    case "getValidationMessages":
      return {
        validationMessages: [
          { id: "r1", type: "Warning", message: "Unused variable" },
          { id: "r2", type: "Error", message: "Missing mandatory input" },
        ],
      };
    default:
      return {};
  }
}

const TOOLS = [
  "createSessionToken",
  "listOpenModules",
  "searchApps",
  "runQuery",
  "getDataModel",
  "getStructures",
  "getActionNames",
  "getScreenNames",
  "getWebBlockNames",
  "getRoleNames",
  "getScriptNames",
  "getScript",
  "getThemeNames",
  "getTheme",
  "getSettings",
  "getValidationMessages",
];

/** Tools that take their arguments inside `input`, per the server's contract. */
const ENVELOPED = new Set(TOOLS.filter((name) => name !== "createSessionToken" && name !== "listOpenModules"));

function start(): Promise<void> {
  server = http.createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      const accept = request.headers.accept ?? "";
      if (!accept.includes("application/json") || !accept.includes("text/event-stream")) {
        response.writeHead(406).end();
        return;
      }
      const message = JSON.parse(body) as { id?: number; method: string; params?: Record<string, unknown> };
      const send = (payload: unknown) => {
        response.writeHead(200, { "content-type": "text/event-stream" });
        response.end(`event: message\ndata: ${JSON.stringify(payload)}\n\n`);
      };
      const fail = (text: string) =>
        send({ jsonrpc: "2.0", id: message.id, error: { code: -32000, message: text } });

      if (message.method === "initialize") {
        send({
          jsonrpc: "2.0",
          id: message.id,
          result: { protocolVersion: "2025-06-18", serverInfo: { name: "outsystems-studio", version: "11" }, capabilities: {} },
        });
        return;
      }
      if (message.method.startsWith("notifications/")) {
        response.writeHead(202).end();
        return;
      }
      if (message.method === "tools/list") {
        send({
          jsonrpc: "2.0",
          id: message.id,
          result: {
            tools: TOOLS.filter((name) => !withheld.has(name)).map((name) => ({
              name,
              description: `${name} on the open module`,
              inputSchema: { type: "object" },
            })),
          },
        });
        return;
      }
      if (message.method !== "tools/call") {
        fail(`unknown method ${message.method}`);
        return;
      }

      const name = String((message.params as { name?: string })?.name);
      const args = ((message.params as { arguments?: Record<string, unknown> })?.arguments ??
        {}) as Record<string, unknown>;
      calls.push({ name, args });

      if (name === "createSessionToken") {
        approvals += 1;
        send({
          jsonrpc: "2.0",
          id: message.id,
          result: { content: [{ type: "text", text: `studio-token-${approvals}` }] },
        });
        return;
      }

      const token = args.sessionToken;
      if (typeof token !== "string" || token.length === 0) {
        fail("This tool requires a valid session token");
        return;
      }
      if (revoked.has(token)) {
        fail("This tool requires a valid session token (the session token is no longer valid)");
        return;
      }
      if (ENVELOPED.has(name) && !args.input) {
        fail(`could not deserialize the arguments of ${name}: expected an input object`);
        return;
      }
      if (ENVELOPED.has(name) && name !== "searchApps" && name !== "runQuery") {
        const eSpaceName = (args.input as Record<string, unknown>).eSpaceName;
        if (eSpaceName !== "tab-1" && eSpaceName !== "tab-2") {
          fail(`MODULE_NOT_LOADED: no open module matches ${String(eSpaceName)}`);
          return;
        }
      }

      try {
        const result = answer(name, args);
        const text = typeof result === "string" ? result : JSON.stringify(result);
        send({ jsonrpc: "2.0", id: message.id, result: { content: [{ type: "text", text }] } });
      } catch (error) {
        fail((error as Error).message);
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address() as { port: number };
      endpoint = `http://127.0.0.1:${address.port}/mcp`;
      resolve();
    });
  });
}

const profileFor = (url = endpoint): ConnectionProfile => ({
  id: "studio-1",
  label: "Service Studio",
  platform: "O11",
  kind: "o11-service-studio",
  portfolioId: "studio-1",
  mcpUrl: url,
  createdAt: new Date().toISOString(),
});

const ctx = (include?: string[]): ConnectorContext => ({
  secret: () => undefined,
  include,
  onProgress: () => undefined,
});

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-mcp-"));
  process.env.TRACE_HUB_DIR = dir;
  calls = [];
  approvals = 0;
  revoked = new Set();
  withheld = new Set();
  await start();
});

afterEach(() => {
  delete process.env.TRACE_HUB_DIR;
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("Service Studio's in-process MCP server", () => {
  it("lists the modules Studio has open, and says which tab is in front", async () => {
    const catalog = await serviceStudioConnector.listAssets!(profileFor(), ctx());
    expect(catalog.assets.map((asset) => asset.name)).toEqual(["TestMobile_CS", "TestMobile"]);
    expect(catalog.assets[0].kind).toBe("Service");
    expect(catalog.assets[0].description).toContain("the tab in front of you");
    expect(catalog.notes[0]).toContain("2 module(s) open");
  });

  it("reads the module the developer picked, and leaves the other one alone", async () => {
    const result = await serviceStudioConnector.fetchPortfolio(profileFor(), ctx(["TestMobile_CS"]));
    expect(result.portfolio.modules).toHaveLength(1);

    const [module] = result.portfolio.modules;
    expect(module.name).toBe("TestMobile_CS");
    expect(module.kind).toBe("Service");
    expect(module.platform).toBe("O11");
    expect(module.sourceKind).toBe("o11-service-studio-mcp");

    expect(module.entities.map((entity) => entity.name)).toEqual(["Student", "Enrolment"]);
    expect(module.entities[0].attributes.map((a) => a.name)).toEqual(["Id", "Name"]);
    expect(module.structures.map((s) => s.name)).toEqual(["StudentSummary"]);
    expect(module.screens.map((s) => `${s.kind}:${s.name}`)).toEqual([
      "Screen:Dashboard",
      "Screen:StudentDetail",
      "Block:StudentCard",
    ]);
    expect(module.roles.map((r) => r.name)).toEqual(["Anonymous", "Registered"]);
    expect(module.dependencies.map((d) => d.module)).toEqual(["TestMobile_IS"]);
    expect(module.settings.map((s) => s.name)).toEqual(["ApiTimeout"]);
  });

  it("names the module by its tab, which is the only value that always resolves", async () => {
    await serviceStudioConnector.fetchPortfolio(profileFor(), ctx(["TestMobile_CS"]));
    const read = calls.find((call) => call.name === "getRoleNames");
    expect((read!.args.input as Record<string, unknown>).eSpaceName).toBe("tab-2");
  });

  it("keeps the module's own logic and drops what came in through a reference", async () => {
    const result = await serviceStudioConnector.fetchPortfolio(profileFor(), ctx(["TestMobile_CS"]));
    const names = result.portfolio.modules[0].actions.map((action) => action.name);
    expect(names).toEqual(["StudentCreate", "StudentDelete"]);
    expect(names).not.toContain("ListAppend");
  });

  it("reads the JavaScript and the stylesheet the module carries", async () => {
    const result = await serviceStudioConnector.fetchPortfolio(profileFor(), ctx(["TestMobile_CS"]));
    const fragments = result.portfolio.modules[0].codeFragments;

    const script = fragments.find((fragment) => fragment.lang === "javascript");
    expect(script?.extracted).toBe(true);
    expect(script?.code).toContain("addEventListener");

    const css = fragments.find((fragment) => fragment.lang === "css");
    expect(css?.extracted).toBe(true);
    expect(css?.code).toContain("box-shadow");
  });

  it("falls back to a plainer query when one names a field the schema lacks", async () => {
    await serviceStudioConnector.fetchPortfolio(profileFor(), ctx(["TestMobile_CS"]));
    const queries = calls
      .filter((call) => call.name === "runQuery")
      .map((call) => String((call.args.input as Record<string, unknown>).query));
    expect(queries[0]).toContain("ExposeReadOnly");
    expect(queries[1]).toContain("Entities");
    expect(queries[1]).not.toContain("ExposeReadOnly");
  });

  it("reads the data model as code when no query answers, and records the gap", async () => {
    const result = await serviceStudioConnector.fetchPortfolio(profileFor(), ctx(["TestMobile"]));
    const [module] = result.portfolio.modules;
    expect(module.entities.map((entity) => entity.name)).toEqual(["Course"]);
    expect(module.extractionGaps.some((gap) => gap.area === "action flows")).toBe(true);
  });

  it("asks the developer to approve the hub once, then reuses the token", async () => {
    await serviceStudioConnector.fetchPortfolio(profileFor(), ctx(["TestMobile_CS"]));
    expect(approvals).toBe(1);
    expect(readStudioToken("studio-1")).toBe("studio-token-1");

    await serviceStudioConnector.fetchPortfolio(profileFor(), ctx(["TestMobile_CS"]));
    expect(approvals).toBe(1);
  });

  it("asks again when Studio has stopped accepting the stored token", async () => {
    await serviceStudioConnector.fetchPortfolio(profileFor(), ctx(["TestMobile_CS"]));
    revoked.add("studio-token-1");

    const result = await serviceStudioConnector.fetchPortfolio(profileFor(), ctx(["TestMobile_CS"]));
    expect(approvals).toBe(2);
    expect(result.portfolio.modules[0].entities.length).toBeGreaterThan(0);
  });

  it("says a read is missing rather than reporting the module as empty", async () => {
    withheld.add("getScreenNames");
    const result = await serviceStudioConnector.fetchPortfolio(profileFor(), ctx(["TestMobile_CS"]));
    const [module] = result.portfolio.modules;

    expect(module.screens.map((screen) => `${screen.kind}:${screen.name}`)).toEqual(["Block:StudentCard"]);
    const gap = module.extractionGaps.find((entry) => entry.area === "screens and blocks");
    expect(gap?.reason).toContain("getScreenNames");
    expect(gap?.remedy).toContain("newer Service Studio");
    expect(result.warnings.some((warning) => warning.includes("no such read"))).toBe(true);
  });

  it("explains that the MCP server has to be started when nothing answers", async () => {
    await expect(
      serviceStudioConnector.fetchPortfolio(profileFor("http://127.0.0.1:1/mcp"), ctx()),
    ).rejects.toThrow(/did not answer/i);
  });

  it("reports what this Studio version offers", async () => {
    const described = await describeStudio(profileFor(), ctx());
    expect(described.endpoint).toBe(endpoint);
    expect(described.tools.map((tool) => tool.name)).toContain("getValidationMessages");
    expect(described.open.map((row) => row.name)).toEqual(["TestMobile_CS", "TestMobile"]);
  });
});

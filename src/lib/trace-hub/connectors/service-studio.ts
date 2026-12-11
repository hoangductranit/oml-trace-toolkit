import { McpSession, type McpTool } from "./mcp-client";
import {
  ConnectorError,
  matchesInclude,
  emptyPortfolio,
  type AssetCatalog,
  type Connector,
  type ConnectionProfile,
  type ConnectorContext,
  type ConnectorResult,
  type EnvironmentOption,
} from "./types";
import { clearStudioToken, readStudioToken, writeStudioToken } from "./studio-token";
import { emptyModule, inferLayerFromName } from "../parsers/module-shell";
import type {
  ActionEl,
  Attribute,
  CodeFragment,
  Entity,
  ModuleKind,
  OmlModule,
  ScreenEl,
  Structure,
} from "../types";

/**
 * Service Studio's in-process MCP server: the module open in front of you.
 *
 * This is the deepest read an OutSystems 11 module has. The `.oml` on disk is
 * encrypted, Service Center hands out the same encrypted container, and
 * LifeTime's package carries generated code but no flows — while Studio holds
 * the live model and will answer questions about it, on this machine, with no
 * credential at all.
 *
 * Three facts about the wire shape it expects, all of which it rejects calls
 * over:
 *
 * 1. **A session token per connection.** `createSessionToken` puts an approval
 *    dialog on the developer's screen and returns a token; every other call
 *    carries it as a top-level `sessionToken`.
 * 2. **Arguments wrapped in `input`.** Every tool but `listOpenModules` and
 *    `createSessionToken` takes `{ input: { … }, sessionToken }`. The flat shape
 *    does not deserialize.
 * 3. **A module named by its tab.** The argument is `eSpaceName`, and the value
 *    that always resolves is the `tabId` from `listOpenModules`: a name open in
 *    two tabs is ambiguous and fails.
 *
 * What a tool answers with is either JSON or Model API C# code, depending on the
 * tool, and which tools exist at all depends on the Studio version. So the
 * catalog is read first and every call is recorded — what was asked, and what
 * came back — because an empty read here is a claim about someone's built.
 */

export const STUDIO_MCP_URL = "http://127.0.0.1:41820/mcp";

const CLIENT_NAME = "OML Trace Hub";

/** How many of a module's scripts and themes to pull the text of. */
const CODE_BUDGET = 25;

export interface StudioTrace {
  what: string;
  call: string;
  got: string;
  error?: string;
}

const NO_TOOL = "this Studio version has no such tool";

interface OpenModule {
  tabId?: string;
  key?: string;
  name?: string;
  moduleType?: string;
  version?: string;
  description?: string;
  isOpen?: boolean;
  isSelected?: boolean;
}

/** Service Studio's own module types, as the canonical model names them. */
const MODULE_KIND: Record<string, ModuleKind> = {
  reactive: "Reactive",
  mobile: "Mobile",
  traditional: "Traditional",
  reactivelibrary: "Library",
  mobilelibrary: "Library",
  traditionallibrary: "Library",
  service: "Service",
};

const kindOf = (moduleType?: string): ModuleKind =>
  MODULE_KIND[(moduleType ?? "").toLowerCase()] ?? "Unknown";

const isTraditional = (moduleType?: string): boolean =>
  (moduleType ?? "").toLowerCase().startsWith("traditional");

export function studioEndpoint(profile: ConnectionProfile): string {
  return profile.mcpUrl?.trim() || STUDIO_MCP_URL;
}

/**
 * The endpoint behind whatever someone typed.
 *
 * People type what Studio showed them, which is a port, a host and port, or the
 * whole address. The port is the part that moves — Studio walks forward from
 * 41820 when it is busy — so a bare number is enough.
 */
export function studioUrlFrom(typed?: string): string | undefined {
  const value = typed?.trim();
  if (!value) return undefined;
  if (/^https?:\/\//i.test(value)) return value.replace(/\/+$/, "").endsWith("/mcp") ? value : `${value.replace(/\/+$/, "")}/mcp`;
  if (/^\d+$/.test(value)) return `http://127.0.0.1:${value}/mcp`;
  const host = value.replace(/\/.*$/, "");
  return `http://${host}${/:\d+$/.test(host) ? "" : ":41820"}/mcp`;
}

/** One conversation with Studio: the catalog, the approval, and the reads. */
class StudioLink {
  private token?: string;
  private tools: McpTool[] = [];
  readonly traces: StudioTrace[] = [];

  constructor(
    private readonly session: McpSession,
    private readonly profileId: string,
    private readonly endpoint: string,
  ) {}

  async open(): Promise<void> {
    try {
      this.tools = await this.session.listTools();
    } catch (error) {
      throw new ConnectorError(
        `Service Studio did not answer on ${this.endpoint} (${(error as Error).message}).`,
        "Its MCP server does not start on its own: start it in Service Studio, on the machine the hub runs on, and check the port it reports. Nothing else is needed — the connection is local and there is no token to paste.",
      );
    }
    this.token = readStudioToken(this.profileId) ?? (await this.mintToken());
  }

  catalog(): McpTool[] {
    return this.tools;
  }

  has(name: string): boolean {
    return this.tools.some((tool) => tool.name === name);
  }

  /** The first of these tools this Studio version offers. */
  pick(...names: string[]): string | undefined {
    return names.find((name) => this.has(name));
  }

  private async mintToken(): Promise<string> {
    const answer = await this.session
      .callTool("createSessionToken", { clientName: CLIENT_NAME })
      .catch((error: Error) => {
        throw new ConnectorError(
          `Service Studio refused to open a session (${error.message}).`,
          "Approve the hub in the dialog Service Studio shows. It names the client, which is why it asks again for every new connection.",
        );
      });

    const token =
      typeof answer === "string"
        ? answer.trim()
        : ((answer as Record<string, unknown> | undefined)?.token as string) ??
          ((answer as Record<string, unknown> | undefined)?.sessionToken as string);

    if (!token || typeof token !== "string") {
      throw new ConnectorError(
        "Service Studio answered the session request without a token.",
        "Approve the hub in Service Studio's dialog and sync again. Dismissing that dialog leaves the connection unapproved.",
      );
    }
    writeStudioToken(this.profileId, token);
    return token;
  }

  /**
   * One read, recorded.
   *
   * `input` is wrapped the way the server expects; pass `undefined` for the two
   * tools that take no arguments but the token. A tool the catalog does not
   * offer is not called at all, and says so.
   */
  async read(
    what: string,
    name: string,
    input?: Record<string, unknown>,
    retried = false,
  ): Promise<unknown> {
    if (!this.has(name)) {
      this.traces.push({ what, call: `${name} — ${NO_TOOL}`, got: "nothing" });
      return undefined;
    }
    const args =
      input === undefined
        ? { sessionToken: this.token }
        : { input, sessionToken: this.token };
    const shown = `${name}(${Object.entries(input ?? {})
      .map(([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`)
      .join(", ")})`;

    try {
      const answer = await this.session.callTool(name, args);
      this.traces.push({ what, call: shown, got: describe(answer) });
      return answer;
    } catch (error) {
      const message = (error as Error).message;
      if (!retried && /session token|not a valid token|unauthor/i.test(message)) {
        clearStudioToken(this.profileId);
        this.token = await this.mintToken();
        return this.read(what, name, input, true);
      }
      this.traces.push({ what, call: shown, got: "an error", error: message });
      return undefined;
    }
  }

  /**
   * The first ModelQL query that answers.
   *
   * A query naming one field the schema does not have fails whole, so the richer
   * shapes are tried first and a plainer one is the fallback. Which one answered
   * is part of the record.
   */
  async query(what: string, eSpaceName: string, queries: string[]): Promise<unknown> {
    if (!this.has("runQuery")) {
      this.traces.push({ what, call: `runQuery — ${NO_TOOL}`, got: "nothing" });
      return undefined;
    }
    const before = this.traces.length;
    for (const query of queries) {
      const answer = await this.read(what, "runQuery", { eSpaceName, query });
      if (answer !== undefined && rowsIn(answer).length > 0) {
        // The shapes that did not fit were probes, not problems: a ladder that
        // ended in an answer should not leave a warning behind for the rungs.
        const successful = this.traces[this.traces.length - 1];
        this.traces.splice(before, this.traces.length - before, successful);
        return answer;
      }
    }
    return undefined;
  }
}

function describe(answer: unknown): string {
  if (answer === undefined || answer === null) return "nothing";
  if (typeof answer === "string") {
    return `${answer.length} characters of ${answer.trimStart().startsWith("[") ? "JSON" : "code"}`;
  }
  if (Array.isArray(answer)) return `${answer.length} row(s)`;
  const keys = Object.keys(answer as Record<string, unknown>);
  return keys.length === 0 ? "an empty object" : `an object with keys ${keys.slice(0, 6).join(", ")}`;
}

/** JSON an MCP tool returned as text, already parsed or still a string. */
function asJson(answer: unknown): unknown {
  if (typeof answer !== "string") return answer;
  const text = answer.trim();
  if (!text.startsWith("[") && !text.startsWith("{")) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Rows out of whatever envelope a tool wrapped them in. */
function rowsIn(answer: unknown, depth = 0): Record<string, unknown>[] {
  const value = asJson(answer);
  if (Array.isArray(value)) return value.filter(isRecord);
  if (!isRecord(value) || depth > 3) return [];
  for (const nested of Object.values(value)) {
    const rows = rowsIn(nested, depth + 1);
    if (rows.length > 0) return rows;
  }
  return [];
}

/** Names out of a name list, which comes back as strings or as rows. */
function namesIn(answer: unknown): string[] {
  const value = asJson(answer);
  if (Array.isArray(value)) {
    return value
      .map((item) =>
        typeof item === "string"
          ? item
          : isRecord(item)
            ? ((item.Name ?? item.name ?? item.ScreenName) as string | undefined)
            : undefined,
      )
      .filter((name): name is string => typeof name === "string" && name.length > 0);
  }
  if (isRecord(value)) {
    for (const nested of Object.values(value)) {
      const names = namesIn(nested);
      if (names.length > 0) return names;
    }
  }
  return [];
}

const field = (row: Record<string, unknown>, ...names: string[]): unknown => {
  for (const name of names) {
    if (row[name] !== undefined) return row[name];
  }
  return undefined;
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;

/**
 * The longest literal in a chunk of Model API code.
 *
 * Studio returns a screen, a script or a theme as the C# that would recreate it,
 * so a script's JavaScript and a theme's CSS are in there as string literals.
 * Mining the longest one gets the body; anything shorter is a name or a flag,
 * and a chunk with no long literal is reported as unread rather than guessed at.
 */
function longestLiteral(code: string): string | undefined {
  let best: string | undefined;
  for (const match of code.matchAll(/@"((?:[^"]|"")*)"/g)) {
    const value = match[1].replace(/""/g, '"');
    if (!best || value.length > best.length) best = value;
  }
  for (const match of code.matchAll(/"((?:\\.|[^"\\]){40,})"/g)) {
    const value = match[1].replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\"/g, '"');
    if (!best || value.length > best.length) best = value;
  }
  return best && best.length >= 40 ? best : undefined;
}

function attributesOf(row: Record<string, unknown>): Attribute[] {
  const list = field(row, "Attributes", "attributes");
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => {
      if (typeof item === "string") return { name: item, dataType: "Unknown" };
      if (!isRecord(item)) return undefined;
      const name = text(field(item, "Name", "name"));
      if (!name) return undefined;
      return {
        name,
        dataType: text(field(item, "DataType", "dataType", "Type", "OriginalType")) ?? "Unknown",
        isMandatory: field(item, "IsMandatory", "Mandatory") === true,
      } satisfies Attribute;
    })
    .filter((attribute): attribute is Attribute => attribute !== undefined);
}

/* ----------------------------------------------------------- one module ---- */

async function readModule(link: StudioLink, row: OpenModule): Promise<OmlModule> {
  const name = row.name ?? row.tabId ?? row.key ?? "module";
  const eSpaceName = row.tabId ?? row.key ?? name;
  const traditional = isTraditional(row.moduleType);
  const built = emptyModule({
    key: `o11:${row.key ?? name}`,
    name,
    platform: "O11",
    kind: kindOf(row.moduleType),
    layer: inferLayerFromName(name),
    sourceKind: "o11-service-studio-mcp",
  });
  built.description = text(row.description);
  const base = { eSpaceName } as Record<string, unknown>;
  const code = { ...base, includeJson: "Never" };

  built.entities = await readEntities(link, name, code);
  built.structures = await readStructures(link, name, code);
  built.actions = await readActions(link, name, base);
  built.screens = await readScreens(link, name, base, traditional);
  built.roles = (namesIn(await link.read(`${name} roles`, "getRoleNames", base)) ?? []).map(
    (role) => ({ name: role }),
  );
  built.codeFragments = await readCode(link, name, base, code, traditional);
  built.settings = await readSettings(link, name, code);
  built.dependencies = await readReferences(link, name, code);

  const validation = await link.read(`${name} validation messages`, "getValidationMessages", {
    ...base,
  });
  const messages = rowsIn(validation);
  if (messages.length > 0) {
    const errors = messages.filter(
      (message) => String(field(message, "type", "Type") ?? "").toLowerCase() === "error",
    ).length;
    built.description = [built.description, `TrueChange: ${messages.length} message(s), ${errors} error(s)`]
      .filter(Boolean)
      .join(" — ");
  }

  recordGaps(built, link, name);
  return built;
}

async function readEntities(
  link: StudioLink,
  name: string,
  code: Record<string, unknown>,
): Promise<Entity[]> {
  const eSpaceName = String(code.eSpaceName);
  const answer = await link.query(`${name} entities`, eSpaceName, [
    "Root { Entities { Name Public Description ExposeReadOnly Attributes { Name DataType IsMandatory } } }",
    "Root { Entities { Name Public Attributes { Name } } }",
    "Root { Entities { Name } }",
  ]);

  const entities: Entity[] = [];
  for (const row of rowsIn(answer)) {
    const entityName = text(field(row, "Name", "name"));
    if (!entityName) continue;
    entities.push({
      name: entityName,
      isPublic: field(row, "Public", "IsPublic") === true,
      exposeReadOnly: field(row, "ExposeReadOnly") === true,
      description: text(field(row, "Description")),
      attributes: attributesOf(row),
      indexes: [],
      foreignKeys: [],
    });
  }

  // The data model also comes back as Model API code, which carries the entities
  // this module reads through its references — useful when the query above found
  // nothing at all.
  if (entities.length === 0) {
    const model = await link.read(`${name} data model`, "getDataModel", code);
    for (const entityName of codeNames(model, /CreateEntity\(\s*"([A-Za-z_][\w]*)"/g)) {
      entities.push({
        name: entityName,
        isPublic: false,
        attributes: [],
        indexes: [],
        foreignKeys: [],
      });
    }
  }
  return entities;
}

async function readStructures(
  link: StudioLink,
  name: string,
  code: Record<string, unknown>,
): Promise<Structure[]> {
  const answer = await link.query(`${name} structures`, String(code.eSpaceName), [
    "Root { Structures { Name Public Attributes { Name DataType } } }",
    "Root { Structures { Name } }",
  ]);
  const structures: Structure[] = [];
  for (const row of rowsIn(answer)) {
    const structureName = text(field(row, "Name", "name"));
    if (!structureName) continue;
    structures.push({
      name: structureName,
      isPublic: field(row, "Public", "IsPublic") === true,
      attributes: attributesOf(row),
    });
  }

  if (structures.length === 0) {
    const answerCode = await link.read(`${name} structures`, "getStructures", code);
    for (const structureName of codeNames(answerCode, /CreateStructure\(\s*"([A-Za-z_][\w]*)"/g)) {
      structures.push({ name: structureName, isPublic: false, attributes: [] });
    }
  }
  return structures;
}

/**
 * The module's own logic.
 *
 * `getActionNames` marks what came in through a reference, and those belong to
 * the producer module, not this one — counting them here is how one module's
 * audit ends up reporting another's actions.
 */
async function readActions(
  link: StudioLink,
  name: string,
  base: Record<string, unknown>,
): Promise<ActionEl[]> {
  const actions: ActionEl[] = [];
  for (const [objectType, kind] of [
    ["server", "Server"],
    ["client", "Client"],
    ["service", "Service"],
  ] as const) {
    const answer = await link.read(`${name} ${objectType} actions`, "getActionNames", {
      ...base,
      objectType,
    });
    for (const row of rowsIn(answer)) {
      if (field(row, "IsReferenced", "isReferenced") === true) continue;
      const actionName = text(field(row, "Name", "name"));
      if (!actionName) continue;
      actions.push({
        name: actionName,
        kind,
        isPublic: field(row, "Public", "IsPublic") === true,
        description: text(field(row, "Description")),
        parameters: [],
        variables: [],
        nodes: [],
      });
    }
    if (rowsIn(answer).length === 0) {
      for (const actionName of namesIn(answer)) {
        actions.push({ name: actionName, kind, isPublic: false, parameters: [], variables: [], nodes: [] });
      }
    }
  }
  return actions;
}

async function readScreens(
  link: StudioLink,
  name: string,
  base: Record<string, unknown>,
  traditional: boolean,
): Promise<ScreenEl[]> {
  const screenTool = traditional ? "getScreenNamesTraditional" : "getScreenNames";
  const blockTool = traditional ? "getWebBlockNamesTraditional" : "getWebBlockNames";
  const screens: ScreenEl[] = [];

  for (const [tool, kind] of [
    [screenTool, "Screen"],
    [blockTool, "Block"],
  ] as const) {
    const answer = await link.read(`${name} ${kind.toLowerCase()}s`, tool, base);
    for (const row of rowsIn(answer)) {
      const screenName = text(field(row, "Name", "name", "ScreenName"));
      if (!screenName) continue;
      screens.push(blankScreen(screenName, kind, text(field(row, "UIFlow", "Flow"))));
    }
    if (rowsIn(answer).length === 0) {
      for (const screenName of namesIn(answer)) screens.push(blankScreen(screenName, kind));
    }
  }
  return screens;
}

const blankScreen = (name: string, kind: "Screen" | "Block", flow?: string): ScreenEl => ({
  name,
  kind,
  flow,
  roles: [],
  widgets: [],
  aggregates: [],
  actions: [],
});

/**
 * The JavaScript and CSS a module carries.
 *
 * This is what the hub's JavaScript and CSS rules need, and the only path that
 * has it for an O11 module: the encrypted `.oml` gives up neither.
 */
async function readCode(
  link: StudioLink,
  name: string,
  base: Record<string, unknown>,
  code: Record<string, unknown>,
  traditional: boolean,
): Promise<CodeFragment[]> {
  const fragments: CodeFragment[] = [];

  const scripts = namesIn(await link.read(`${name} scripts`, "getScriptNames", base));
  for (const script of scripts.slice(0, CODE_BUDGET)) {
    const answer = await link.read(`${name} script ${script}`, "getScript", {
      ...code,
      objectName: script,
    });
    const body = typeof answer === "string" ? longestLiteral(answer) : undefined;
    fragments.push({
      name: script,
      lang: "javascript",
      owner: name,
      ownerKind: "Module",
      code: body,
      extracted: Boolean(body),
      reason: body
        ? undefined
        : "Service Studio returned this script as Model API code with no script body in it",
    });
  }

  const themeTool = traditional ? "getThemeNamesTraditional" : "getThemeNames";
  const themeRead = traditional ? "getThemeTraditional" : "getTheme";
  const themes = namesIn(await link.read(`${name} themes`, themeTool, base));
  for (const theme of themes.slice(0, CODE_BUDGET)) {
    const answer = await link.read(`${name} theme ${theme}`, themeRead, {
      ...code,
      objectName: theme,
    });
    const body = typeof answer === "string" ? longestLiteral(answer) : undefined;
    fragments.push({
      name: `${theme}.css`,
      lang: "css",
      owner: theme,
      ownerKind: "Theme",
      code: body,
      extracted: Boolean(body),
      reason: body ? undefined : "Service Studio returned this theme without its stylesheet text",
    });
  }
  return fragments;
}

async function readSettings(
  link: StudioLink,
  name: string,
  code: Record<string, unknown>,
): Promise<OmlModule["settings"]> {
  const answer = await link.read(`${name} settings`, "getSettings", code);
  const rows = rowsIn(answer);
  if (rows.length > 0) {
    return rows
      .map((row) => {
        const settingName = text(field(row, "Name", "name"));
        return settingName
          ? {
              name: settingName,
              value: text(field(row, "Value", "DefaultValue")),
              isSecret: field(row, "IsSecret", "Secret") === true,
            }
          : undefined;
      })
      .filter((setting): setting is NonNullable<typeof setting> => setting !== undefined);
  }
  return codeNames(answer, /CreateSiteProperty\(\s*"([A-Za-z_][\w]*)"/g).map((settingName) => ({
    name: settingName,
  }));
}

async function readReferences(
  link: StudioLink,
  name: string,
  code: Record<string, unknown>,
): Promise<OmlModule["dependencies"]> {
  const answer = await link.query(`${name} references`, String(code.eSpaceName), [
    "Root { References { Name Description } }",
    "Root { References { Name } }",
  ]);
  const producers = new Set<string>();
  for (const row of rowsIn(answer)) {
    const producer = text(field(row, "Name", "name", "ProducerName"));
    if (producer && producer !== name) producers.add(producer);
  }
  return [...producers].map((module) => ({ module }));
}

/** Names mined out of Model API code, when there is no structured answer. */
function codeNames(answer: unknown, pattern: RegExp): string[] {
  if (typeof answer !== "string") return [];
  return [...new Set([...answer.matchAll(pattern)].map((match) => match[1]))];
}

/**
 * What this read did not get.
 *
 * Every part that came back empty names the call behind it, so a module with no
 * screens is a statement about this Studio version's catalog or about the
 * module, and the reader can tell which.
 */
function recordGaps(built: OmlModule, link: StudioLink, name: string): void {
  /** One part, judged on its own read rather than on the module as a whole. */
  const gapFor = (what: string, area: string, empty: boolean) => {
    if (!empty) return;
    const trace = link.traces.find((entry) => entry.what === `${name} ${what}`);
    if (!trace) return;
    built.extractionGaps.push({
      area,
      reason: trace.error
        ? `${trace.call} failed: ${trace.error}`
        : `${trace.call} answered ${trace.got}`,
      remedy: trace.call.includes(NO_TOOL)
        ? "This read needs a newer Service Studio. Everything else in this module was still read."
        : "Open the module in Service Studio, let it finish loading, and sync again.",
    });
  };

  const count = (kind: "Screen" | "Block") =>
    built.screens.filter((screen) => screen.kind === kind).length;

  gapFor("entities", "entities", built.entities.length === 0);
  gapFor("screens", "screens and blocks", count("Screen") === 0);
  gapFor("blocks", "blocks", count("Block") === 0);
  gapFor("server actions", "logic", built.actions.length === 0);
  gapFor("scripts", "JavaScript", built.codeFragments.every((fragment) => fragment.lang !== "javascript"));
  gapFor("themes", "stylesheets", built.codeFragments.every((fragment) => fragment.lang !== "css"));

  // Flows are the one thing no read in this catalog returns as structure: the
  // single-element reads answer with Model API code, which names an action's
  // nodes but not their order or their payloads.
  if (built.actions.length > 0) {
    built.extractionGaps.push({
      area: "action flows",
      reason:
        "Service Studio's reads return an action as Model API code, so this module has its actions and their signatures but not their flow nodes",
      remedy:
        "Rules that need a node — SQL, JavaScript inside a flow, transaction and exception placement — do not run on this module. The embedded scripts and stylesheets were read.",
    });
  }
}

/* -------------------------------------------------------------- connector ---- */

async function link(profile: ConnectionProfile, ctx: ConnectorContext): Promise<StudioLink> {
  const endpoint = studioEndpoint(profile);
  const session = new McpSession({
    endpoint,
    fetchImpl: ctx.fetchImpl,
    onProgress: undefined,
    timeoutMs: 120_000,
  });
  const studio = new StudioLink(session, profile.id, endpoint);
  await studio.open();
  return studio;
}

async function openModules(studio: StudioLink): Promise<OpenModule[]> {
  const tool = studio.pick("listOpenModules", "listApps");
  if (!tool) {
    throw new ConnectorError(
      "Service Studio answered, but its MCP server offers no way to list open modules.",
      "This Studio build predates the module listing. Update Service Studio, or import the module's application package instead.",
    );
  }
  const answer = await studio.read("open modules", tool, undefined);
  const rows = rowsIn(answer).filter((row) => field(row, "isOpen", "IsOpen") !== false);
  if (rows.length === 0) {
    throw new ConnectorError(
      "Service Studio has no module open.",
      "Open the module you want read in Service Studio and sync again. The hub reads the modules you have open, and nothing else.",
    );
  }
  return rows.map((row) => ({
    tabId: text(field(row, "tabId", "TabId")),
    key: text(field(row, "key", "Key")),
    name: text(field(row, "name", "Name")),
    moduleType: text(field(row, "moduleType", "ModuleType")),
    version: text(field(row, "version", "Version")),
    description: text(field(row, "description", "Description")),
    isOpen: field(row, "isOpen", "IsOpen") !== false,
    isSelected: field(row, "isSelected", "IsSelected") === true,
  }));
}

export const serviceStudioConnector: Connector = {
  kind: "o11-service-studio",
  label: "Service Studio (OutSystems 11, open on this machine)",
  depth:
    "The deepest read an O11 module has: the live model of every module open in Service Studio — entities, structures, actions, screens, blocks, roles, settings, references, and the JavaScript and CSS the module carries. Action flow nodes are not in this catalog's answers, and that is recorded per module.",
  requiredSecrets: [],
  // Studio is logged in to one environment and reads the module in front of
  // you, so an environment choice would change nothing about what comes back.
  environmentScoped: false,
  credentialHelp: {
    summary:
      "No credential and no network. Service Studio is already signed in to your environment, and its MCP server runs on your own machine — so the hub must run on that machine too.",
    steps: [
      "Open the modules you want read in Service Studio 11 (11.55.91 or newer).",
      "Start its MCP server. It does not start on its own, and the hub says so if nothing is listening.",
      "Sync. Service Studio asks you to approve the hub once per connection; the approval is what mints the session token.",
      `If Studio reports a different port, put the address here — the default is ${STUDIO_MCP_URL}.`,
    ],
  },

  async listEnvironments(profile, ctx): Promise<EnvironmentOption[]> {
    const studio = await link(profile, ctx);
    const answer = await studio.read("environment", "searchApps", {});
    const environment = isRecord(asJson(answer))
      ? text(field(asJson(answer) as Record<string, unknown>, "environment", "Environment"))
      : undefined;
    return environment ? [{ key: environment, name: environment, isDefault: true }] : [];
  },

  async listAssets(profile, ctx): Promise<AssetCatalog> {
    const studio = await link(profile, ctx);
    const rows = await openModules(studio);
    return {
      assets: rows.map((row) => ({
        key: `o11:${row.key ?? row.tabId ?? row.name}`,
        name: row.name ?? row.tabId ?? "module",
        platform: "O11" as const,
        kind: row.moduleType ?? "module",
        description: [
          row.isSelected ? "the tab in front of you" : undefined,
          row.version ? `version ${row.version}` : undefined,
          row.description,
        ]
          .filter(Boolean)
          .join(" · "),
      })),
      notes: [`Service Studio has ${rows.length} module(s) open.`],
      warnings: [],
    };
  },

  async fetchPortfolio(profile, ctx): Promise<ConnectorResult> {
    const notes: string[] = [];
    const warnings: string[] = [];
    const endpoint = studioEndpoint(profile);

    ctx.onProgress?.(`Asking Service Studio at ${endpoint} which modules are open…`);
    const studio = await link(profile, ctx);
    const rows = await openModules(studio);
    notes.push(
      `Service Studio has ${rows.length} module(s) open: ${rows
        .map((row) => `${row.name ?? row.tabId}${row.moduleType ? ` (${row.moduleType})` : ""}`)
        .join(", ")}.`,
    );

    const wanted = ctx.include ?? profile.include;
    const match = ctx.includeMatch ?? profile.includeMatch;
    const inScope = rows.filter((row) => matchesInclude(row.name ?? row.tabId ?? "", wanted, match));
    if (wanted && wanted.length > 0) {
      notes.push(
        `${inScope.length} of them are in scope: ${
          inScope.map((row) => row.name ?? row.tabId).join(", ") || "none"
        }.`,
      );
    }

    const modules: OmlModule[] = [];
    for (const row of inScope) {
      const name = row.name ?? row.tabId ?? "module";
      ctx.onProgress?.(`Reading ${name} from Service Studio…`);
      const read = await readModule(studio, row);
      notes.push(
        `${name}: ${read.entities.length} entit(ies), ${read.screens.length} screen(s) and block(s), ${read.actions.length} action(s), ${read.codeFragments.length} code fragment(s).`,
      );
      modules.push(read);
    }

    // A part that came back empty names the call behind it, rather than letting
    // a module look like it holds nothing.
    for (const trace of studio.traces) {
      if (trace.error) warnings.push(`${trace.what}: ${trace.call} failed — ${trace.error}`);
      else if (trace.call.includes(NO_TOOL)) {
        warnings.push(`${trace.what}: this Service Studio version offers no such read.`);
      }
    }

    return { portfolio: emptyPortfolio(profile, modules), notes, warnings };
  },
};

/** The catalog this Studio offers, for the connection panel. */
export async function describeStudio(
  profile: ConnectionProfile,
  ctx: ConnectorContext,
): Promise<{ endpoint: string; tools: McpTool[]; open: OpenModule[] }> {
  const studio = await link(profile, ctx);
  const open = await openModules(studio).catch(() => [] as OpenModule[]);
  return { endpoint: studioEndpoint(profile), tools: studio.catalog(), open };
}

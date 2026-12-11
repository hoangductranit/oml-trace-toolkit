import {
  ConnectorError,
  type AssetCatalog,
  type EnvironmentOption,
  emptyPortfolio,
  httpBinary,
  httpJson,
  matchesInclude,
  type Connector,
  type ConnectionProfile,
  type ConnectorContext,
  type ConnectorResult,
} from "./types";
import type { OmlModule } from "../types";
import { parseFile } from "../parsers";
import { emptyModule, inferKindFromName, inferLayerFromName } from "../parsers/module-shell";
import { MODULE_KIND_LABEL } from "../parsers/platform-detect";
import { buildModuleFromFragments } from "../parsers/oml-fragments";

/**
 * The three ways into an OutSystems 11 environment, in order of how much they
 * can read.
 *
 * 1. Service Studio's in-process MCP server. The developer opens the modules and
 *    the hub reads the live model, which is the only path that gives node-level
 *    logic without guessing. It is local, so there is no credential at all.
 * 2. LifeTime's source-code endpoint. One token, one ZIP per application, and
 *    the generated C#, JavaScript and CSS inside it. The flows are not in it,
 *    but the embedded code is, which is what the CSS, JavaScript and SQL rules
 *    need.
 * 3. Service Center's module binary. Gives the `.oml` itself, which the hub can
 *    only read as far as the container allows (see the `.oml` reader).
 *
 * All three write the same canonical model, so an audit does not care which one
 * filled the cache — only the extraction gaps differ, and those are reported.
 */

/* --------------------------------------------------- Service Studio (MCP) ---- */

interface McpResponse {
  result?: { content?: { type: string; text?: string }[]; structuredContent?: unknown };
  error?: { code: number; message: string };
}

async function mcpCall(url: string, name: string, args: Record<string, unknown>): Promise<unknown> {
  const body = {
    jsonrpc: "2.0",
    id: Math.floor(Math.random() * 1e6),
    method: "tools/call",
    params: { name, arguments: args },
  };
  const response = await httpJson<McpResponse>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    timeoutMs: 60_000,
  });
  if (response.error) {
    throw new ConnectorError(`Service Studio refused ${name}: ${response.error.message}`);
  }
  if (response.result?.structuredContent !== undefined) return response.result.structuredContent;

  const text = response.result?.content?.find((c) => c.type === "text")?.text;
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export const serviceStudioConnector: Connector = {
  kind: "o11-service-studio",
  label: "O11 Service Studio (in-process MCP server)",
  depth:
    "The deepest read available: the live model of every module open in Service Studio, including action flows, nodes, queries and embedded code.",
  requiredSecrets: [],
  credentialHelp: {
    summary:
      "No credential at all. Service Studio is already signed in to your environment, and its MCP server runs on your own machine, so the hub reads the modules you have open.",
    steps: [
      "Open the modules you want read in Service Studio 11.",
      "Turn on the MCP server under Tools, then MCP Server, and note the port it reports.",
      "Add that address here, for example http://127.0.0.1:41820/mcp, and sync.",
    ],
  },

  async listAssets(profile: ConnectionProfile, ctx: ConnectorContext): Promise<AssetCatalog> {
    const names = await openModuleNames(profile, ctx);
    return {
      assets: names.map((name) => ({
        key: `o11:${name}`,
        name,
        platform: "O11" as const,
        kind: MODULE_KIND_LABEL[inferKindFromName(name)],
        description: `${inferLayerFromName(name)} layer, by its name`,
      })),
      notes: [`Service Studio has ${names.length} module(s) open.`],
      warnings: [],
    };
  },

  async fetchPortfolio(profile: ConnectionProfile, ctx: ConnectorContext): Promise<ConnectorResult> {
    const notes: string[] = [];
    const warnings: string[] = [];
    const url = profile.mcpUrl ?? "http://127.0.0.1:41820/mcp";

    ctx.onProgress?.(`Asking Service Studio at ${url} which modules are open…`);
    const names = await openModuleNames(profile, ctx);
    notes.push(`Service Studio has ${names.length} module(s) open: ${names.join(", ")}.`);

    const wanted = ctx.include ?? profile.include;
    const inScope = names.filter((n) => matchesInclude(n, wanted, ctx.includeMatch ?? profile.includeMatch));
    if (wanted && wanted.length > 0) {
      notes.push(`${inScope.length} of them are in scope: ${inScope.join(", ") || "none"}.`);
    }

    const modules: OmlModule[] = [];
    for (const name of inScope) {
      ctx.onProgress?.(`Reading ${name} from Service Studio…`);
      const shell = emptyModule({
        key: `o11:${name}`,
        name,
        platform: "O11",
        kind: inferKindFromName(name),
        layer: inferLayerFromName(name),
        sourceKind: "o11-service-studio-mcp",
      });

      const fragments: { name: string; xml: string }[] = [];
      for (const [tool, args] of [
        ["getDataModel", { module: name }],
        ["getDataExposure", { module: name }],
      ] as const) {
        try {
          const answer = await mcpCall(url, tool, args as Record<string, unknown>);
          if (typeof answer === "string" && answer.includes("<")) {
            fragments.push({ name: `${tool}.xml`, xml: answer });
          } else if (answer && typeof answer === "object") {
            notes.push(`${name}: ${tool} answered with a structured payload.`);
            Object.assign(shell, mergeStructured(shell, answer));
          }
        } catch (error) {
          warnings.push(`${name}: ${tool} failed (${(error as Error).message}).`);
        }
      }

      try {
        const messages = await mcpCall(url, "getValidationMessages", { module: name });
        const list = Array.isArray(messages) ? messages : [];
        if (list.length > 0) {
          notes.push(`${name}: Service Studio reports ${list.length} validation message(s).`);
        }
      } catch {
        /* optional */
      }

      const built = fragments.length > 0 ? buildModuleFromFragments(shell, fragments) : shell;
      if (fragments.length === 0 && built.actions.length === 0 && built.entities.length === 0) {
        built.extractionGaps = [
          {
            area: "module model",
            reason:
              "Service Studio answered, but its reply for this module did not carry a model this version of the hub can read",
            remedy:
              "Check that the module is fully loaded in Service Studio, or export it and import the file into the hub instead.",
          },
        ];
      }
      modules.push(built);
    }

    return { portfolio: emptyPortfolio(profile, modules), notes, warnings };
  },
};

/**
 * Which modules Service Studio has open. This is the whole scope of this
 * connector: it reads what the person is looking at, nothing else.
 */
async function openModuleNames(
  profile: ConnectionProfile,
  ctx: ConnectorContext,
): Promise<string[]> {
  const url = profile.mcpUrl ?? "http://127.0.0.1:41820/mcp";
  let open: unknown;
  try {
    open = await mcpCall(url, "listOpenModules", {});
  } catch {
    throw new ConnectorError(
      `Service Studio did not answer on ${url}.`,
      "Open Service Studio, start its MCP server (Tools, then the MCP server entry), and confirm the port in the hub's connection settings. Nothing else is needed: the connection is local, so there is no token.",
    );
  }

  const names = extractModuleNames(open);
  if (names.length === 0) {
    throw new ConnectorError(
      "Service Studio answered but reported no open modules.",
      "Open the modules you want to audit in Service Studio and run the sync again.",
    );
  }
  ctx.onProgress?.(`Service Studio has ${names.length} module(s) open.`);
  return names;
}

function extractModuleNames(answer: unknown): string[] {
  if (Array.isArray(answer)) {
    return answer
      .map((item) =>
        typeof item === "string"
          ? item
          : typeof item === "object" && item
            ? ((item as Record<string, unknown>).name as string) ??
              ((item as Record<string, unknown>).moduleName as string)
            : undefined,
      )
      .filter((n): n is string => Boolean(n));
  }
  if (answer && typeof answer === "object") {
    const record = answer as Record<string, unknown>;
    for (const key of ["modules", "openModules", "items"]) {
      if (Array.isArray(record[key])) return extractModuleNames(record[key]);
    }
  }
  if (typeof answer === "string") {
    return answer
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter((s) => /^[A-Za-z][\w.]*$/.test(s));
  }
  return [];
}

/** Copies whatever a structured MCP answer carried that maps onto the model. */
function mergeStructured(base: OmlModule, answer: object): Partial<OmlModule> {
  const record = answer as Record<string, unknown>;
  const out: Partial<OmlModule> = {};
  if (Array.isArray(record.entities)) out.entities = record.entities as OmlModule["entities"];
  if (Array.isArray(record.structures)) out.structures = record.structures as OmlModule["structures"];
  if (Array.isArray(record.screens)) out.screens = record.screens as OmlModule["screens"];
  if (Array.isArray(record.actions)) out.actions = record.actions as OmlModule["actions"];
  if (Array.isArray(record.roles)) out.roles = record.roles as OmlModule["roles"];
  if (Array.isArray(record.restEndpoints)) {
    out.restEndpoints = record.restEndpoints as OmlModule["restEndpoints"];
  }
  if (typeof record.description === "string") out.description = record.description;
  return { ...out, key: base.key };
}

/* -------------------------------------------------------------- LifeTime ---- */

interface LifeTimeApplication {
  Key?: string;
  Name?: string;
  Kind?: string;
}

interface LifeTimeVersion {
  Key?: string;
  Version?: string;
  CreatedOn?: string;
}

/** The applications LifeTime knows about, with the authenticated base URL. */
async function lifeTimeApplications(
  profile: ConnectionProfile,
  ctx: ConnectorContext,
): Promise<{
  apps: LifeTimeApplication[];
  auth: Record<string, string>;
  base: string;
  host: string;
}> {
  const host = profile.host;
  if (!host) throw new ConnectorError("This LifeTime connection has no host.");

  const token = ctx.secret(profile.secretEnv?.token ?? "LIFETIME_TOKEN");
  if (!token) {
    throw new ConnectorError(
      "The LifeTime token is not in the environment.",
      "Create a service account in LifeTime with Download Source Code, then set LIFETIME_TOKEN and sync again.",
    );
  }
  const auth = { Authorization: `Bearer ${token}` };
  const base = `https://${host}/lifetimeapi/rest/v2`;

  ctx.onProgress?.("Listing applications in LifeTime…");
  const apps = await httpJson<LifeTimeApplication[]>(`${base}/applications`, { headers: auth });
  return { apps, auth, base, host };
}

export const lifeTimeConnector: Connector = {
  kind: "o11-lifetime",
  label: "O11 LifeTime (generated source code)",
  depth:
    "Every application's generated C#, JavaScript and CSS, plus whatever model XML the package carries. Action flows are not in this package, so logic rules run on the code, not on the nodes.",
  requiredSecrets: [
    {
      env: "LIFETIME_TOKEN",
      description: "LifeTime service account token with the Download Source Code permission",
    },
  ],
  credentialHelp: {
    summary:
      "LifeTime's API authenticates with a service-account token, not with your own login, so there is no browser sign-in to cache. Generate the token once and paste it here.",
    steps: [
      "Open LifeTime and go to User Management, then Service Accounts.",
      "Create a service account, or open an existing one.",
      "Give it at least Download Source Code on the applications you want read.",
      "Copy the token it shows and paste it below.",
    ],
    url: ({ host }) => (host ? `https://${host}/lifetime/ServiceAccounts.aspx` : undefined),
  },

  environmentScoped: true,

  async listEnvironments(
    profile: ConnectionProfile,
    ctx: ConnectorContext,
  ): Promise<EnvironmentOption[]> {
    const { auth, base } = await lifeTimeApplications(profile, ctx);
    const rows = await httpJson<{ Key?: string; Name?: string }[]>(`${base}/environments`, {
      headers: auth,
    });
    const saved = (profile.environment ?? "development").toLowerCase();
    return rows.map((row, index) => {
      const name = row.Name ?? "Unnamed";
      const key = row.Key ?? name;
      return {
        key,
        name,
        isDefault: name.toLowerCase() === saved || key.toLowerCase() === saved || index === 0,
      };
    });
  },

  async listAssets(profile: ConnectionProfile, ctx: ConnectorContext): Promise<AssetCatalog> {
    const { apps } = await lifeTimeApplications(profile, ctx);
    return {
      assets: apps
        .filter((app) => app.Name)
        .map((app) => ({
          key: app.Key ?? app.Name!,
          name: app.Name!,
          platform: "O11" as const,
          kind: app.Kind,
        })),
      notes: [`LifeTime lists ${apps.length} application(s).`],
      warnings: [],
    };
  },

  async fetchPortfolio(profile: ConnectionProfile, ctx: ConnectorContext): Promise<ConnectorResult> {
    const notes: string[] = [];
    const warnings: string[] = [];
    const { apps, auth, base } = await lifeTimeApplications(profile, ctx);

    const wanted = ctx.include ?? profile.include;
    const inScope = apps.filter((a) => matchesInclude(a.Name ?? "", wanted, ctx.includeMatch ?? profile.includeMatch));
    notes.push(
      `${inScope.length} of ${apps.length} application(s) in scope` +
        (wanted && wanted.length > 0 ? `: ${inScope.map((a) => a.Name).join(", ") || "none"}` : "") +
        ".",
    );

    const environments = await httpJson<{ Key?: string; Name?: string }[]>(`${base}/environments`, {
      headers: auth,
    });
    // A sync's own choice wins over the connection's saved one, by key or name.
    const chosen = (ctx.environment ?? profile.environment ?? "development").toLowerCase();
    const environment =
      environments.find(
        (e) =>
          (e.Key ?? "").toLowerCase() === chosen || (e.Name ?? "").toLowerCase() === chosen,
      ) ?? environments[0];
    if (!environment?.Key) {
      throw new ConnectorError(
        "No LifeTime environment could be resolved.",
        `Environments returned: ${environments.map((e) => e.Name).join(", ") || "none"}.`,
      );
    }
    notes.push(`Reading from ${environment.Name} (${environment.Key}).`);

    const modules: OmlModule[] = [];
    for (const app of inScope) {
      if (!app.Key) continue;
      ctx.onProgress?.(`Downloading source for ${app.Name}…`);
      try {
        const versions = await httpJson<LifeTimeVersion[]>(
          `${base}/applications/${app.Key}/versions?MaximumVersionsToReturn=1`,
          { headers: auth },
        );
        const version = versions[0]?.Key;
        if (!version) throw new ConnectorError("the application has no published version");

        const zip = await httpBinary(
          `${base}/applications/${app.Key}/versions/${version}/sourcecodeaccess?EnvironmentKey=${environment.Key}`,
          { headers: auth, timeoutMs: 300_000 },
        );
        const parsed = parseFile(zip, {
          fileName: `${app.Name}.zip`,
          platform: "O11",
          app: app.Name,
        });
        notes.push(...parsed.notes);
        for (const mod of parsed.modules) {
          modules.push({ ...mod, sourceKind: "o11-lifetime-source", app: app.Name, revision: Number(versions[0]?.Version?.split(".").pop() ?? "") || undefined });
        }
      } catch (error) {
        warnings.push(`${app.Name}: ${(error as Error).message}`);
      }
    }

    if (modules.length === 0) {
      warnings.push(
        "No module could be read. The source-code download is capped (around 150 MB per request), so a very large application may need to be fetched per module instead.",
      );
    }
    return { portfolio: emptyPortfolio(profile, modules, environment.Name), notes, warnings };
  },
};

/* --------------------------------------------------------- Service Center ---- */

export const serviceCenterConnector: Connector = {
  kind: "o11-service-center",
  label: "O11 Service Center (module binary)",
  depth:
    "The `.oml` of each module. The container is compressed and partly encrypted, so this gives the module's identity and whatever fragments can be read, and records a gap for the rest.",
  requiredSecrets: [
    { env: "SERVICE_CENTER_USER", description: "Service Center user with access to the modules" },
    { env: "SERVICE_CENTER_PASSWORD", description: "That user's password" },
  ],
  credentialHelp: {
    summary:
      "Service Center takes the same user name and password you type into its own login page. It is plain HTTP basic auth, so there is no sign-in page to cache a session from.",
    steps: [
      "Use a Service Center user that can see the modules, ideally a read-only one.",
      "Paste the user name and password below.",
      "Remember that a `.oml` read this way is encrypted, so expect module identity plus gaps rather than full logic.",
    ],
    url: ({ host }) => (host ? `https://${host}/ServiceCenter` : undefined),
  },

  async fetchPortfolio(profile: ConnectionProfile, ctx: ConnectorContext): Promise<ConnectorResult> {
    const notes: string[] = [];
    const warnings: string[] = [];
    const host = profile.host;
    if (!host) throw new ConnectorError("This Service Center connection has no host.");

    const user = ctx.secret(profile.secretEnv?.user ?? "SERVICE_CENTER_USER");
    const password = ctx.secret(profile.secretEnv?.password ?? "SERVICE_CENTER_PASSWORD");
    if (!user || !password) {
      throw new ConnectorError(
        "The Service Center credentials are not in the environment.",
        "Set SERVICE_CENTER_USER and SERVICE_CENTER_PASSWORD and sync again.",
      );
    }

    const names = ctx.include ?? profile.include ?? [];
    if (names.length === 0) {
      throw new ConnectorError(
        "Service Center has no listing this connector can page through, so it needs the module names.",
        "Add the module names to this connection's include list (one per module), or use the LifeTime connector, which lists applications itself.",
      );
    }

    const modules: OmlModule[] = [];
    for (const name of names) {
      ctx.onProgress?.(`Requesting ${name} from Service Center…`);
      const envelope =
        `<?xml version="1.0" encoding="utf-8"?>` +
        `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">` +
        `<soap:Body><GetModuleBinary xmlns="http://www.outsystems.com">` +
        `<moduleName>${name}</moduleName>` +
        `</GetModuleBinary></soap:Body></soap:Envelope>`;

      try {
        const response = await httpBinary(`https://${host}/ServiceCenter/OMLProcessor.asmx`, {
          method: "POST",
          headers: {
            "Content-Type": "text/xml; charset=utf-8",
            SOAPAction: "http://www.outsystems.com/GetModuleBinary",
            Authorization: `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`,
          },
          body: envelope,
          timeoutMs: 180_000,
        });

        const text = response.toString("utf8");
        const encoded = /<GetModuleBinaryResult>([\s\S]*?)<\/GetModuleBinaryResult>/.exec(text)?.[1];
        if (!encoded) {
          throw new ConnectorError("the SOAP answer carried no module binary");
        }
        const oml = Buffer.from(encoded, "base64");
        const parsed = parseFile(oml, { fileName: `${name}.oml`, platform: "O11" });
        notes.push(...parsed.notes);
        for (const mod of parsed.modules) {
          modules.push({ ...mod, sourceKind: "o11-service-center" });
        }
      } catch (error) {
        warnings.push(`${name}: ${(error as Error).message}`);
      }
    }

    if (modules.length === 0) {
      warnings.push(
        "Nothing was read. Service Center's OML endpoint differs between platform versions and is not a documented API; the Service Studio MCP connector is the supported way to read a live O11 model.",
      );
    }
    return { portfolio: emptyPortfolio(profile, modules), notes, warnings };
  },
};

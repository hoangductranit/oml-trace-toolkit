import {
  ConnectorError,
  emptyPortfolio,
  matchesInclude,
  type AssetCatalog,
  type EnvironmentOption,
  type Connector,
  type ConnectionProfile,
  type ConnectorContext,
  type ConnectorResult,
} from "./types";
import type {
  ActionEl,
  ActionKind,
  Entity,
  ModuleDependency,
  OmlModule,
  RoleEl,
  ScreenEl,
  Structure,
} from "../types";
import { emptyModule, odcLayerFor } from "../parsers/module-shell";
import { ODC_ASSET_LABEL, odcAssetKindFromType } from "../parsers/platform-detect";
import { McpSession, pickTool, rowsOf, type McpTool } from "./mcp-client";
import { accessTokenFor, markUsed, readSignIn } from "./oauth-store";

/**
 * ODC over the tenant's own MCP endpoint.
 *
 * This is the connector that needs no key and no secret. The endpoint is
 * `https://<tenant>/mcp`, it registers the hub as a client on the spot, and the
 * person signs in on the tenant's normal login page in their own browser. The
 * refresh token that comes back is what makes it a one-time act.
 *
 * What it reads are the tenant's typed, read-only lookups: the app list and the
 * per-type indexes of entities, screens, actions, structures and roles. None of
 * them runs a model, so a sync still costs zero AI tokens. What they do not
 * carry is the inside of an action — the flow nodes, the SQL text, the
 * JavaScript — so every module synced this way says so as an extraction gap,
 * and no rule that needs a flow pretends to have seen one.
 */

const pickStr = (row: Record<string, unknown>, ...keys: string[]): string | undefined => {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim().length > 0) return value.trim();
    if (typeof value === "number") return String(value);
  }
  return undefined;
};

const pickBool = (row: Record<string, unknown>, ...keys: string[]): boolean | undefined => {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "boolean") return value;
    if (value === "true" || value === "True") return true;
    if (value === "false" || value === "False") return false;
  }
  return undefined;
};

/** The lookups the hub wants, and how to recognise each one in the catalog. */
const LOOKUPS = {
  apps: { name: /app[_-]?(list|search)|list[_-]?apps/i, describes: /list .*applications|search .*apps/i },
  entities: { name: /context.*entit|entit.*(list|search)/i, describes: /\bentities\b/i },
  screens: { name: /context.*screen|screen.*(list|search)/i, describes: /\bscreens\b/i },
  actions: { name: /context.*action|action.*(list|search)/i, describes: /\bactions\b/i },
  structures: { name: /context.*structure|structure.*(list|search)/i, describes: /\bstructures\b/i },
  roles: { name: /context.*role|role.*(list|search)/i, describes: /\broles\b/i },
  refs: { name: /app[_-]?refs|refs|dependenc/i, describes: /references|dependencies/i },
} as const;

type LookupName = keyof typeof LOOKUPS;

function resolveLookups(tools: McpTool[]): {
  found: Partial<Record<LookupName, McpTool>>;
  missing: LookupName[];
} {
  const found: Partial<Record<LookupName, McpTool>> = {};
  const missing: LookupName[] = [];
  for (const [key, wants] of Object.entries(LOOKUPS) as [LookupName, { name: RegExp; describes: RegExp }][]) {
    const tool = pickTool(tools, wants);
    if (tool) found[key] = tool;
    else missing.push(key);
  }
  return { found, missing };
}

/**
 * Calls a lookup for one app, trying the argument names the catalog uses.
 *
 * The per-type lookups default to owned rows only when an app is named; the
 * inherited rows from OutSystemsUI and friends are asked for explicitly so the
 * dependency picture is not silently narrow.
 */
async function lookupRows(
  session: McpSession,
  tool: McpTool,
  app: string | undefined,
  keys: string[],
): Promise<Record<string, unknown>[]> {
  const args: Record<string, unknown> = app ? { app, owned_only: false } : {};
  const result = await session.callTool(tool.name, args);
  return rowsOf(result, keys);
}

function actionKindFor(row: Record<string, unknown>): ActionKind {
  const raw = (pickStr(row, "kind", "Kind", "type", "Type", "actionKind") ?? "").toLowerCase();
  if (raw.includes("client")) return "Client";
  if (raw.includes("screen")) return "ScreenAction";
  if (raw.includes("data")) return "DataAction";
  if (raw.includes("function")) return "Function";
  if (raw.includes("timer")) return "Timer";
  if (raw.includes("service")) return "Service";
  return "Server";
}

interface AppRow {
  name: string;
  key: string;
  type?: string;
  description?: string;
}

function appRowsOf(rows: Record<string, unknown>[]): AppRow[] {
  return rows.map((row) => ({
    name: pickStr(row, "name", "Name", "assetName", "displayName") ?? "Unnamed",
    key: pickStr(row, "key", "Key", "assetKey", "id") ?? "",
    type: pickStr(row, "type", "Type", "kind", "assetType"),
    description: pickStr(row, "description", "Description"),
  }));
}

/** Signs in and reads the tenant's tool catalog, which every read starts with. */
async function openSession(
  profile: ConnectionProfile,
  ctx: ConnectorContext,
): Promise<{ session: McpSession; host: string; tools: McpTool[]; notes: string[] }> {
  if (!profile.host) throw new ConnectorError("This connection has no tenant host.");
  if (!readSignIn(profile.id)) {
    throw new ConnectorError(
      "This connection has not been signed in yet.",
      "Open it and choose Sign in with OutSystems. Nothing is read from the tenant until you do.",
    );
  }

  ctx.onProgress?.("Renewing the sign-in…");
  const { token, host, endpoint } = await accessTokenFor(profile.id, ctx.fetchImpl);
  const session = new McpSession({
    endpoint,
    token,
    fetchImpl: ctx.fetchImpl,
    onProgress: ctx.onProgress,
  });

  ctx.onProgress?.("Reading the tenant's tool catalog…");
  const server = await session.initialize();
  const tools = await session.listTools();
  markUsed(profile.id);
  return {
    session,
    host,
    tools,
    notes: [
      `Signed in to ${host} as a person; ${tools.length} tool(s) offered` +
        `${server.serverName ? ` by ${server.serverName}` : ""}. No key or secret was used.`,
    ],
  };
}

/**
 * Opens the session and lists the apps, which is the first half of both a sync
 * and a listing. Keeping it in one place means a picker and a sync always agree
 * about what this tenant holds.
 */
async function openAndListApps(
  profile: ConnectionProfile,
  ctx: ConnectorContext,
): Promise<{ session: McpSession; host: string; apps: AppRow[]; notes: string[]; warnings: string[]; found: Partial<Record<LookupName, McpTool>> }> {
  const warnings: string[] = [];
  const { session, host, tools, notes } = await openSession(profile, ctx);

  const { found, missing } = resolveLookups(tools);
  if (missing.length > 0) {
    warnings.push(
      `This tenant's catalog has no lookup for: ${missing.join(", ")}. Those parts are left empty rather than guessed.`,
    );
  }
  if (!found.apps) {
    throw new ConnectorError(
      "This tenant's MCP catalog offers no way to list applications.",
      `Tools offered: ${tools.map((t) => t.name).join(", ").slice(0, 400)}.`,
    );
  }

  ctx.onProgress?.("Listing applications…");
  const apps = appRowsOf(
    await lookupRows(session, found.apps, undefined, ["apps", "applications", "items", "results"]),
  );
  return { session, host, apps, notes, warnings, found };
}

export const odcMcpConnector: Connector = {
  kind: "odc-mcp",
  label: "ODC (browser sign-in, no key or secret)",
  depth:
    "Apps, entities with attributes, screens, actions with signatures, structures, roles and references, read from the tenant's own indexes. Action flows, SQL text and JavaScript are not in those indexes, and every module says so.",
  requiredSecrets: [],
  signIn: {
    summary:
      "The tenant's MCP endpoint signs a person in, not an API client: it registers the hub on the spot and sends you to your normal OutSystems login page. Nothing is typed here and no key or secret exists to lose.",
    steps: [
      "Add the connection with your tenant host, for example mycompany.outsystems.dev.",
      "Choose Sign in with OutSystems. The tenant's login page opens in your browser.",
      "Sign in as yourself. The hub keeps the refresh token locally and renews the access token on its own.",
      "If the browser cannot reach the hub's loopback address, copy the address it lands on and paste it back here.",
    ],
  },

  // The tenant's own indexes are tenant-wide: the same entities and screens come
  // back whichever environment you have in mind, because they describe the model
  // rather than a deployment. So the environments are worth showing and a choice
  // among them would narrow nothing, and claiming otherwise would be a lie about
  // where the data came from.
  environmentScoped: false,

  async listEnvironments(
    profile: ConnectionProfile,
    ctx: ConnectorContext,
  ): Promise<EnvironmentOption[]> {
    const { session, tools } = await openSession(profile, ctx);
    const envTool = pickTool(tools, { name: /env[_-]?list|list[_-]?env/i, describes: /environments/i });
    if (!envTool) return [];

    const portfolioTool = pickTool(tools, {
      name: /portfolio[_-]?list/i,
      describes: /portfolios/i,
    });
    const portfolios = new Map<string, string>();
    if (portfolioTool) {
      for (const row of await lookupRows(session, portfolioTool, undefined, ["portfolios", "items", "results"])) {
        const key = pickStr(row, "key", "Key");
        const name = pickStr(row, "name", "Name");
        if (key && name) portfolios.set(key, name);
      }
    }

    const saved = (profile.environment ?? "").toLowerCase();
    return (await lookupRows(session, envTool, undefined, ["environments", "envs", "items", "results"])).map(
      (row) => {
        const name = pickStr(row, "name", "Name") ?? "Unnamed";
        const key = pickStr(row, "key", "Key", "envKey") ?? name;
        const portfolioKey = pickStr(row, "portfolioKey", "PortfolioKey");
        return {
          key,
          name,
          // Two portfolios can both hold a "Development", so the portfolio's
          // name is what tells them apart. Its own domain is the fallback.
          portfolio: (portfolioKey ? portfolios.get(portfolioKey) : undefined) ??
            pickStr(row, "builtinDomain", "BuiltinDomain"),
          isDefault: saved.length > 0 && (name.toLowerCase() === saved || key.toLowerCase() === saved),
        };
      },
    );
  },

  async listAssets(profile: ConnectionProfile, ctx: ConnectorContext): Promise<AssetCatalog> {
    const { apps, notes, warnings, host } = await openAndListApps(profile, ctx);
    notes.push(`${apps.length} app(s) on ${host}.`);
    return {
      assets: apps.map((app) => ({
        key: app.key || app.name,
        name: app.name,
        platform: "ODC" as const,
        kind: ODC_ASSET_LABEL[odcAssetKindFromType(app.type, app.name)],
        description: app.description,
      })),
      notes,
      warnings,
    };
  },

  async fetchPortfolio(profile: ConnectionProfile, ctx: ConnectorContext): Promise<ConnectorResult> {
    const { session, host, apps, notes, warnings, found } = await openAndListApps(profile, ctx);
    const wanted = ctx.include ?? profile.include;
    const appRows = apps.filter((app) => matchesInclude(app.name, wanted, ctx.includeMatch ?? profile.includeMatch));
    notes.push(
      wanted && wanted.length > 0
        ? `${appRows.length} of ${apps.length} app(s) on ${host} are in scope: ${appRows.map((a) => a.name).join(", ") || "none"}.`
        : `${appRows.length} app(s) in scope on ${host}.`,
    );
    if (appRows.length === 0 && wanted && wanted.length > 0) {
      warnings.push(
        `Nothing on ${host} matched ${wanted.join(", ")}. The tenant lists: ${apps.map((a) => a.name).join(", ").slice(0, 300)}.`,
      );
    }

    const modules: OmlModule[] = [];
    for (const app of appRows) {
      ctx.onProgress?.(`Reading ${app.name}…`);
      const kind = odcAssetKindFromType(app.type, app.name);
      const shell = emptyModule({
        key: app.key || app.name,
        name: app.name,
        platform: "ODC",
        kind,
        layer: odcLayerFor(kind),
        app: app.name,
        sourceKind: "odc-mcp",
      });

      try {
        const [entityRows, screenRows, actionRows, structureRows, roleRows, refRows] = await Promise.all([
          found.entities ? lookupRows(session, found.entities, app.name, ["entities", "items", "results"]) : [],
          found.screens ? lookupRows(session, found.screens, app.name, ["screens", "items", "results"]) : [],
          found.actions ? lookupRows(session, found.actions, app.name, ["actions", "items", "results"]) : [],
          found.structures ? lookupRows(session, found.structures, app.name, ["structures", "items", "results"]) : [],
          found.roles ? lookupRows(session, found.roles, app.name, ["roles", "items", "results"]) : [],
          found.refs ? lookupRows(session, found.refs, app.name, ["references", "refs", "items", "results"]) : [],
        ]);

        const owned = (row: Record<string, unknown>) => pickBool(row, "isReferenced", "IsReferenced") !== true;

        const entities: Entity[] = entityRows.filter(owned).map((row) => ({
          name: pickStr(row, "name", "Name") ?? "Unnamed",
          isPublic: pickBool(row, "isPublic", "IsPublic") ?? true,
          isStatic: pickBool(row, "isStatic", "IsStatic"),
          exposeReadOnly: pickBool(row, "exposeReadOnly", "isReadOnly") ?? true,
          description: pickStr(row, "description", "Description"),
          attributes: (Array.isArray(row.attributes) ? row.attributes : [])
            .filter((a): a is Record<string, unknown> => typeof a === "object" && a !== null)
            .map((attribute) => ({
              name: pickStr(attribute, "name", "Name") ?? "Unnamed",
              dataType: pickStr(attribute, "dataType", "DataType", "type") ?? "Unknown",
              isMandatory: pickBool(attribute, "isMandatory", "IsMandatory"),
              isIdentifier: pickBool(attribute, "isIdentifier", "IsIdentifier"),
              description: pickStr(attribute, "description", "Description"),
            })),
          indexes: [],
          foreignKeys: [],
        }));

        const screens: ScreenEl[] = screenRows.filter(owned).map((row) => {
          const roles = Array.isArray(row.roles)
            ? (row.roles as unknown[]).filter((r): r is string => typeof r === "string")
            : typeof row.roles === "string"
              ? [row.roles]
              : [];
          return {
            name: pickStr(row, "name", "Name") ?? "Unnamed",
            kind: (pickStr(row, "kind", "Kind") ?? "").toLowerCase().includes("block") ? "Block" : "Screen",
            flow: pickStr(row, "flow", "Flow", "uiFlow"),
            description: pickStr(row, "description", "Description"),
            isPublic: pickBool(row, "isPublic", "IsPublic"),
            roles,
            anonymous: pickBool(row, "isAnonymous", "anonymous") ?? roles.length === 0,
            widgets: [],
            aggregates: [],
            actions: [],
          };
        });

        const actions: ActionEl[] = actionRows.filter(owned).map((row) => ({
          name: pickStr(row, "name", "Name") ?? "Unnamed",
          kind: actionKindFor(row),
          isPublic: pickBool(row, "isPublic", "IsPublic") ?? false,
          owner: pickStr(row, "owner", "screen", "Screen"),
          description: pickStr(row, "description", "Description"),
          isFunction: pickBool(row, "isFunction", "IsFunction"),
          parameters: (Array.isArray(row.parameters) ? row.parameters : [])
            .filter((p): p is Record<string, unknown> => typeof p === "object" && p !== null)
            .map((parameter) => ({
              name: pickStr(parameter, "name", "Name") ?? "Unnamed",
              dataType: pickStr(parameter, "dataType", "DataType", "type") ?? "Unknown",
              direction: (pickStr(parameter, "direction", "Direction") ?? "In").toLowerCase().startsWith("out")
                ? ("Out" as const)
                : ("In" as const),
              isMandatory: pickBool(parameter, "isMandatory", "IsMandatory"),
            })),
          variables: [],
          nodes: [],
        }));

        const structures: Structure[] = structureRows.filter(owned).map((row) => ({
          name: pickStr(row, "name", "Name") ?? "Unnamed",
          isPublic: pickBool(row, "isPublic", "IsPublic") ?? true,
          description: pickStr(row, "description", "Description"),
          attributes: [],
        }));

        const roles: RoleEl[] = roleRows.filter(owned).map((row) => ({
          name: pickStr(row, "name", "Name") ?? "Unnamed",
          isPublic: pickBool(row, "isPublic", "IsPublic"),
          description: pickStr(row, "description", "Description"),
        }));

        // Inherited rows name their producer, which is the reference graph the
        // per-type lookups can give without a separate call.
        const producers = new Map<string, Set<string>>();
        for (const row of [...entityRows, ...screenRows, ...actionRows, ...structureRows]) {
          const producer = pickStr(row, "producerAssetName", "producerName", "ProducerAssetName");
          if (!producer || producer === app.name) continue;
          const element = pickStr(row, "name", "Name");
          const set = producers.get(producer) ?? new Set<string>();
          if (element) set.add(element);
          producers.set(producer, set);
        }
        for (const row of refRows) {
          const producer = pickStr(row, "name", "Name", "producerAssetName", "assetName");
          if (producer && producer !== app.name && !producers.has(producer)) {
            producers.set(producer, new Set());
          }
        }
        const dependencies: ModuleDependency[] = [...producers.entries()].map(([module, elements]) => ({
          module,
          elements: [...elements],
          kind: "Mixed",
        }));

        modules.push({
          ...shell,
          description: app.description,
          entities,
          screens,
          actions,
          structures,
          roles,
          dependencies,
          extractionGaps: [
            {
              area: "action flows, SQL and client-side code",
              reason:
                "The tenant's read-only lookups carry element names, signatures and attributes, not the inside of an action: no flow nodes, no query text, no JavaScript or CSS.",
              remedy:
                "For those, add the ODC API client connection, which downloads the published source-code package, or drop the app's package here. Every rule that needs a flow stays silent on this module until then.",
            },
          ],
        });
        notes.push(
          `${app.name}: ODC ${ODC_ASSET_LABEL[kind]} — ${entities.length} entit(ies), ${screens.length} screen(s), ` +
            `${actions.length} action(s), ${roles.length} role(s), ${dependencies.length} reference(s).`,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        warnings.push(`${app.name}: ${message}`);
        modules.push({
          ...shell,
          extractionGaps: [
            {
              area: "app contents",
              reason: message,
              remedy:
                "Sign in again if the token was refused, then sync. Until this app is read, nothing inside it is audited.",
            },
          ],
        });
      }
    }

    return { portfolio: emptyPortfolio(profile, modules), notes, warnings };
  },
};

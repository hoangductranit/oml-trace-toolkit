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
import {
  argsFor,
  describeCall,
  describeShape,
  McpSession,
  pickTool,
  rowsOf,
  type McpTool,
} from "./mcp-client";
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

/** The element types a generic lookup is asked for, one call each. */
const ELEMENT_TYPES: Record<Exclude<LookupName, "apps" | "refs">, string> = {
  entities: "entity",
  screens: "screen",
  actions: "action",
  structures: "structure",
  roles: "role",
};

/** One lookup to call: the tool, and the element type to ask it for. */
interface Lookup {
  tool: McpTool;
  type?: string;
  /** True when this came from a single generic lookup rather than a typed one. */
  generic?: boolean;
}

/**
 * Resolves the catalog's lookups, falling back to a single generic one.
 *
 * A tenant may expose one typed tool per element kind, or one lookup that takes
 * the kind as an argument. Both are normal, so a missing typed tool is only
 * really missing when there is no generic lookup either — which is what used to
 * leave a module with no screens and no explanation.
 */
function resolveLookups(tools: McpTool[]): {
  found: Partial<Record<LookupName, Lookup>>;
  missing: LookupName[];
  generic?: McpTool;
} {
  const found: Partial<Record<LookupName, Lookup>> = {};
  const missing: LookupName[] = [];

  const generic = pickTool(tools, {
    name: /^context([_-](search|list|lookup|elements))?$/i,
    describes: /elements of|typed.*lookups|entities, actions, screens/i,
  });

  for (const [key, wants] of Object.entries(LOOKUPS) as [LookupName, { name: RegExp; describes: RegExp }][]) {
    const tool = pickTool(tools, wants);
    if (tool) {
      found[key] = { tool, type: ELEMENT_TYPES[key as keyof typeof ELEMENT_TYPES] };
      continue;
    }
    const type = ELEMENT_TYPES[key as keyof typeof ELEMENT_TYPES];
    if (generic && type) found[key] = { tool: generic, type, generic: true };
    else missing.push(key);
  }
  return { found, missing, generic };
}

/** What stands in for a call that was never made. */
const NO_LOOKUP = "no lookup in this catalog";

/** A call that was made, what it answered, and in which shape. */
export interface LookupTrace {
  what: string;
  call: string;
  rows: number;
  shape?: string;
  error?: string;
}

/**
 * Calls one lookup for one app and keeps a record of what came back.
 *
 * Arguments come from the tool's own schema rather than a guess, and when a
 * call is refused or answers no rows, the call and the shape of the answer are
 * kept so the sync can say why a module looks empty instead of presenting an
 * empty module as a fact about the app.
 */
async function lookupRows(
  session: McpSession,
  lookup: Lookup,
  what: string,
  target: { app?: string; appKey?: string },
  keys: string[],
): Promise<{ rows: Record<string, unknown>[]; trace: LookupTrace }> {
  const attempt = async (
    args: Record<string, unknown>,
  ): Promise<{ rows: Record<string, unknown>[]; trace: LookupTrace }> => {
    const call = describeCall(lookup.tool.name, args);
    try {
      const result = await session.callTool(lookup.tool.name, args);
      const rows = rowsOf(result, keys);
      return {
        rows,
        trace: { what, call, rows: rows.length, shape: rows.length === 0 ? describeShape(result) : undefined },
      };
    } catch (error) {
      return {
        rows: [],
        trace: { what, call, rows: 0, error: error instanceof Error ? error.message : String(error) },
      };
    }
  };

  const first = await attempt(
    argsFor(lookup.tool, {
      app: target.app,
      appKey: target.appKey,
      // A typed lookup already knows its element kind; only a generic one is
      // told which kind to answer for.
      type: lookup.generic ? lookup.type : undefined,
      // The typed lookups default to owned rows when an app is named; the
      // inherited rows name their producer, which is the reference graph.
      ownedOnly: target.app ? false : undefined,
      limit: 500,
    }),
  );
  if (first.rows.length > 0 || !target.app) return first;

  // A refusal is usually an argument the schema did not advertise, so the
  // documented shape is worth one try before calling the app empty. It keeps
  // the inherited rows, which are the reference graph.
  const fallback: Record<string, unknown> = { app: target.app, owned_only: false };
  if (lookup.generic && lookup.type) fallback.type = lookup.type;
  const second = await attempt(fallback);
  return second.rows.length > 0 ? second : first;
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
): Promise<{
  session: McpSession;
  host: string;
  apps: AppRow[];
  notes: string[];
  warnings: string[];
  found: Partial<Record<LookupName, Lookup>>;
  tools: McpTool[];
}> {
  const warnings: string[] = [];
  const { session, host, tools, notes } = await openSession(profile, ctx);

  const { found, missing, generic } = resolveLookups(tools);
  if (missing.length > 0) {
    warnings.push(
      `This tenant's catalog has no lookup for: ${missing.join(", ")}. Those parts are left empty rather than guessed. ` +
        `It offers: ${tools.map((t) => t.name).join(", ").slice(0, 400)}.`,
    );
  }
  if (generic) {
    notes.push(
      `This tenant answers element lookups through one tool, ${generic.name}, asked once per element kind.`,
    );
  }
  if (!found.apps) {
    throw new ConnectorError(
      "This tenant's MCP catalog offers no way to list applications.",
      `Tools offered: ${tools.map((t) => t.name).join(", ").slice(0, 400)}.`,
    );
  }

  ctx.onProgress?.("Listing applications…");
  const listing = await lookupRows(session, found.apps, "apps", {}, [
    "apps",
    "applications",
    "items",
    "results",
  ]);
  if (listing.trace.error) {
    throw new ConnectorError(
      `This tenant refused ${listing.trace.call}: ${listing.trace.error}`,
      "Sign in again if the token was refused. Otherwise the tool's parameters differ from the ones the hub sent; run `npm run hub -- tools <connection>` to see the catalog.",
    );
  }
  const apps = appRowsOf(listing.rows);
  return { session, host, apps, notes, warnings, found, tools };
}

/**
 * The tenant's tool catalog, with the parameters each lookup declares.
 *
 * When a sync comes back thin, this is the answer: it shows which lookups this
 * tenant offers, which the hub matched to what it wanted, and what each one
 * takes. Nothing is read from the apps themselves.
 */
export async function describeCatalog(
  profile: ConnectionProfile,
  ctx: ConnectorContext,
): Promise<{
  host: string;
  tools: { name: string; description?: string; parameters: string[]; usedFor?: string }[];
  matched: Record<string, string>;
  missing: string[];
}> {
  const { session, host, tools, notes } = await openSession(profile, ctx);
  void session;
  void notes;
  const { found, missing } = resolveLookups(tools);

  const usedFor = new Map<string, string[]>();
  const matched: Record<string, string> = {};
  for (const [what, lookup] of Object.entries(found) as [LookupName, Lookup][]) {
    matched[what] = lookup.generic ? `${lookup.tool.name} (type=${lookup.type})` : lookup.tool.name;
    usedFor.set(lookup.tool.name, [...(usedFor.get(lookup.tool.name) ?? []), what]);
  }

  return {
    host,
    tools: tools.map((tool) => {
      const schema = tool.inputSchema as { properties?: Record<string, unknown> } | undefined;
      return {
        name: tool.name,
        description: tool.description?.split("\n")[0]?.slice(0, 160),
        parameters: Object.keys(schema?.properties ?? {}),
        usedFor: usedFor.get(tool.name)?.join(", "),
      };
    }),
    matched,
    missing,
  };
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
      const listed = await lookupRows(session, { tool: portfolioTool }, "portfolios", {}, [
        "portfolios",
        "items",
        "results",
      ]);
      for (const row of listed.rows) {
        const key = pickStr(row, "key", "Key");
        const name = pickStr(row, "name", "Name");
        if (key && name) portfolios.set(key, name);
      }
    }

    const saved = (profile.environment ?? "").toLowerCase();
    const environments = await lookupRows(session, { tool: envTool }, "environments", {}, [
      "environments",
      "envs",
      "items",
      "results",
    ]);
    return environments.rows.map(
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
        const target = { app: app.name, appKey: app.key || undefined };
        const ask = async (name: LookupName, what: string, keys: string[]) =>
          found[name]
            ? lookupRows(session, found[name]!, what, target, keys)
            : {
                rows: [] as Record<string, unknown>[],
                trace: { what, call: NO_LOOKUP, rows: 0 } as LookupTrace,
              };

        const [entities_, screens_, actions_, structures_, roles_, refs_] = await Promise.all([
          ask("entities", "entities", ["entities", "items", "results"]),
          ask("screens", "screens", ["screens", "items", "results"]),
          ask("actions", "actions", ["actions", "items", "results"]),
          ask("structures", "structures", ["structures", "items", "results"]),
          ask("roles", "roles", ["roles", "items", "results"]),
          ask("refs", "references", ["references", "refs", "items", "results"]),
        ]);
        const traces = [entities_, screens_, actions_, structures_, roles_, refs_].map((r) => r.trace);
        const entityRows = entities_.rows;
        const screenRows = screens_.rows;
        const actionRows = actions_.rows;
        const structureRows = structures_.rows;
        const roleRows = roles_.rows;
        const refRows = refs_.rows;

        // An empty module is a claim about the app, so it only gets made with
        // the call that produced it attached.
        for (const trace of traces) {
          if (trace.rows > 0) continue;
          if (trace.error) {
            warnings.push(`${app.name}: ${trace.what} — ${trace.call} was refused: ${trace.error}`);
          } else if (trace.call === NO_LOOKUP) {
            warnings.push(`${app.name}: no ${trace.what} read — this tenant's catalog offers no lookup for them.`);
          } else {
            warnings.push(
              `${app.name}: no ${trace.what}. ${trace.call}` +
                `${trace.shape ? ` answered ${trace.shape}` : " answered no rows"}.`,
            );
          }
        }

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
          // A refs answer can be a report about itself rather than a reference:
          // the platform says so when an app is not indexed yet.
          const unavailable = pickStr(row, "fallbackReason", "FallbackReason", "reason");
          if (unavailable) {
            warnings.push(
              `${app.name}: this tenant cannot list references yet (${unavailable}), so its libraries and the apps it uses are not followed.`,
            );
            continue;
          }
          const producer = pickStr(row, "name", "Name", "producerAssetName", "assetName");
          if (producer && producer !== app.name && !producers.has(producer)) {
            producers.set(producer, new Set());
          }
        }
        if (producers.size === 0 && (refs_.trace.error || refs_.trace.call === NO_LOOKUP)) {
          warnings.push(
            `${app.name}: nothing could say what it references, so no library or related app was pulled in with it. ` +
              (refs_.trace.error
                ? `${refs_.trace.call} was refused: ${refs_.trace.error}`
                : "This tenant's catalog has no references lookup, and no inherited element named its producer."),
          );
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

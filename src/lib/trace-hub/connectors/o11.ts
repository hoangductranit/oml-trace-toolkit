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

/**
 * The two environment-wide ways into an OutSystems 11 infrastructure.
 *
 * The deepest read is neither of them: it is Service Studio's in-process MCP
 * server, which reads the live model of the module open in front of you and
 * lives in `service-studio.ts`. These two are what a server can offer without
 * anybody having Studio open.
 *
 * 1. LifeTime's source-code endpoint. One token, one ZIP per application, and
 *    the generated C#, JavaScript and CSS inside it. The flows are not in it,
 *    but the embedded code is, which is what the CSS, JavaScript and SQL rules
 *    need.
 * 2. Service Center's module binary. Gives the `.oml` itself, which the hub can
 *    only read as far as the container allows (see the `.oml` reader).
 *
 * Every path writes the same canonical model, so an audit does not care which
 * one filled the cache — only the extraction gaps differ, and those are
 * reported.
 */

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

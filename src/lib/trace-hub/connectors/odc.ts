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
import { emptyModule, odcLayerFor } from "../parsers/module-shell";
import { ODC_ASSET_LABEL, odcAssetKindFromType } from "../parsers/platform-detect";

/**
 * ODC connector.
 *
 * One API Client in the ODC portal, with the Asset management permission, gives
 * a client id and secret. The connector exchanges them for a token once per
 * sync, lists the portfolio's environments and deployed assets, then asks the
 * Asset Repository API for each asset's source code. That answer is a
 * short-lived presigned URL which authenticates itself, so the token is not sent
 * with the download.
 *
 * The download is a package, so the parsers do the rest. Where an asset has no
 * source-code revision the connector records the asset with an extraction gap
 * rather than leaving it out, because a missing module silently narrows every
 * later audit.
 */
interface TokenResponse {
  access_token: string;
  expires_in?: number;
  token_type?: string;
}

interface EnvironmentRow {
  key?: string;
  Key?: string;
  name?: string;
  Name?: string;
}

interface AssetRow {
  key?: string;
  Key?: string;
  name?: string;
  Name?: string;
  type?: string;
  Type?: string;
  revisionNumber?: number;
  RevisionNumber?: number;
  version?: string;
}

interface SourceCodeResponse {
  sourceCodeBinaryUrl?: string;
  SourceCodeBinaryUrl?: string;
  sourceCodeDigest?: string;
  SourceCodeDigest?: string;
}

const pick = <T>(...values: (T | undefined)[]): T | undefined => values.find((v) => v !== undefined);

/**
 * Authenticates, resolves the environment, and lists what is deployed in it.
 *
 * Both a listing and a sync start here, so the picker can only ever offer
 * assets a sync would really find.
 */
async function deployedAssets(
  profile: ConnectionProfile,
  ctx: ConnectorContext,
): Promise<{
  assets: AssetRow[];
  notes: string[];
  auth: Record<string, string>;
  envKey: string;
  envName: string;
}> {
  const notes: string[] = [];
  const host = profile.host;
  if (!host) throw new ConnectorError("This ODC connection has no tenant host.");

  const clientId = ctx.secret(profile.secretEnv?.clientId ?? "ODC_CLIENT_ID");
  const clientSecret = ctx.secret(profile.secretEnv?.clientSecret ?? "ODC_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    throw new ConnectorError(
      "The ODC API Client credentials are not in the environment.",
      "Set ODC_CLIENT_ID and ODC_CLIENT_SECRET (in your shell, or in .env.local for the web hub) and run the sync again. They are read at sync time and never stored.",
    );
  }

  ctx.onProgress?.("Authenticating with ODC…");
  const token = await authenticate(host, clientId, clientSecret);
  const auth = { Authorization: `Bearer ${token}` };
  notes.push(`Authenticated against ${host} with the API Client's client-credentials grant.`);

  ctx.onProgress?.("Listing environments…");
  const environments = await httpJson<EnvironmentRow[] | { items?: EnvironmentRow[] }>(
    `https://${host}/api/portfolio/v2/environments`,
    { headers: auth },
  );
  const envRows = Array.isArray(environments) ? environments : (environments.items ?? []);
  // A sync's own choice wins over the connection's saved one, by key or name,
  // and a tenant with no match falls back to the first rather than guessing.
  const chosen = (ctx.environment ?? profile.environment ?? "development").toLowerCase();
  const target =
    envRows.find(
      (e) =>
        (pick(e.key, e.Key) ?? "").toLowerCase() === chosen ||
        (pick(e.name, e.Name) ?? "").toLowerCase() === chosen,
    ) ?? envRows[0];
  const envKey = pick(target?.key, target?.Key);
  if (!envKey) {
    throw new ConnectorError(
      "No environment could be resolved for this tenant.",
      `Environments returned: ${envRows.map((e) => pick(e.name, e.Name)).join(", ") || "none"}.`,
    );
  }
  const envName = pick(target?.name, target?.Name) ?? envKey;
  notes.push(`Reading from the ${envName} environment (${envKey}).`);

  ctx.onProgress?.("Listing deployed assets…");
  const assets = await httpJson<AssetRow[] | { items?: AssetRow[] }>(
    `https://${host}/api/portfolio/v2/environments/${envKey}/deployed-assets`,
    { headers: auth },
  );
  return {
    assets: Array.isArray(assets) ? assets : (assets.items ?? []),
    notes,
    auth,
    envKey,
    envName,
  };
}

async function authenticate(host: string, id: string, secret: string): Promise<string> {
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: id,
    client_secret: secret,
  });
  const token = await httpJson<TokenResponse>(`https://${host}/identity/v1/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!token.access_token) {
    throw new ConnectorError(
      "ODC returned no access token",
      "Check that the API Client is enabled and has the Asset management permission.",
    );
  }
  return token.access_token;
}

export const odcConnector: Connector = {
  kind: "odc",
  label: "ODC (Portfolio and Asset Repository APIs)",
  depth:
    "Module shape, entities, screens and embedded code from the published source-code package. Node-level logic depends on what the package contains for each asset type.",
  requiredSecrets: [
    { env: "ODC_CLIENT_ID", description: "API Client id from the ODC portal" },
    { env: "ODC_CLIENT_SECRET", description: "API Client secret, shown once when the client is created" },
  ],
  credentialHelp: {
    summary:
      "ODC's source-code APIs authenticate as an API Client, not as a person, so there is no browser sign-in to cache. Create the client once in the portal and paste its two values here.",
    steps: [
      "Open the ODC portal as a user with the Administrator role.",
      "Go to Organization settings, then API clients, and create a client.",
      "Give it the Asset management permission, which is what reads deployed assets and their source code.",
      "Copy the client id and the secret the portal shows once, and paste them below.",
    ],
    url: ({ host }) => (host ? `https://${host}/organization-settings/api-clients` : undefined),
  },

  environmentScoped: true,

  async listEnvironments(
    profile: ConnectionProfile,
    ctx: ConnectorContext,
  ): Promise<EnvironmentOption[]> {
    const host = profile.host;
    if (!host) throw new ConnectorError("This ODC connection has no tenant host.");
    const clientId = ctx.secret(profile.secretEnv?.clientId ?? "ODC_CLIENT_ID");
    const clientSecret = ctx.secret(profile.secretEnv?.clientSecret ?? "ODC_CLIENT_SECRET");
    if (!clientId || !clientSecret) {
      throw new ConnectorError("The ODC API Client credentials are not in the environment.");
    }
    const token = await authenticate(host, clientId, clientSecret);
    const rows = await httpJson<EnvironmentRow[] | { items?: EnvironmentRow[] }>(
      `https://${host}/api/portfolio/v2/environments`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const envRows = Array.isArray(rows) ? rows : (rows.items ?? []);
    const saved = (profile.environment ?? "development").toLowerCase();
    return envRows.map((row, index) => {
      const name = pick(row.name, row.Name) ?? "Unnamed";
      const key = pick(row.key, row.Key) ?? name;
      return {
        key,
        name,
        isDefault: name.toLowerCase() === saved || key.toLowerCase() === saved || index === 0,
      };
    });
  },

  async listAssets(profile: ConnectionProfile, ctx: ConnectorContext): Promise<AssetCatalog> {
    const { assets, notes, envName } = await deployedAssets(profile, ctx);
    return {
      assets: assets.map((asset) => {
        const name = pick(asset.name, asset.Name) ?? "Unnamed";
        return {
          key: pick(asset.key, asset.Key) ?? name,
          name,
          platform: "ODC" as const,
          kind: ODC_ASSET_LABEL[odcAssetKindFromType(pick(asset.type, asset.Type), name)],
          description: asset.version ? `version ${asset.version}` : undefined,
        };
      }),
      notes: [...notes, `${assets.length} asset(s) deployed in ${envName}.`],
      warnings: [],
    };
  },

  async fetchPortfolio(
    profile: ConnectionProfile,
    ctx: ConnectorContext,
  ): Promise<ConnectorResult> {
    const warnings: string[] = [];
    const host = profile.host!;
    const { assets, notes, auth, envName } = await deployedAssets(profile, ctx);

    const wanted = ctx.include ?? profile.include;
    const assetRows = assets.filter((a) => matchesInclude(pick(a.name, a.Name) ?? "", wanted, ctx.includeMatch ?? profile.includeMatch));
    notes.push(
      `${assetRows.length} of ${assets.length} asset(s) in scope` +
        (wanted && wanted.length > 0
          ? `: ${assetRows.map((a) => pick(a.name, a.Name)).join(", ") || "none"}`
          : "") +
        ".",
    );

    const modules: OmlModule[] = [];
    for (const asset of assetRows) {
      const name = pick(asset.name, asset.Name) ?? "Unnamed";
      const key = pick(asset.key, asset.Key);
      const revision = pick(asset.revisionNumber, asset.RevisionNumber);
      if (!key) {
        warnings.push(`${name} has no asset key in the portfolio listing, so it was skipped.`);
        continue;
      }

      ctx.onProgress?.(`Reading ${name}…`);
      try {
        const source = await httpJson<SourceCodeResponse>(
          `https://${host}/api/assets/v1/assets/${key}/revisions/${revision ?? 0}/source-code`,
          { headers: auth },
        );
        const url = pick(source.sourceCodeBinaryUrl, source.SourceCodeBinaryUrl);
        const digest = pick(source.sourceCodeDigest, source.SourceCodeDigest);
        if (!url) throw new ConnectorError("the source-code response carried no download URL");

        // The presigned URL authenticates itself; sending the bearer as well is
        // rejected by the storage layer.
        notes.push(
          `${name}: ODC ${ODC_ASSET_LABEL[odcAssetKindFromType(pick(asset.type, asset.Type), name)]}.`,
        );
        const buffer = await httpBinary(url);
        const parsed = parseFile(buffer, { fileName: `${name}.zip`, platform: "ODC", app: name });

        if (parsed.modules.length === 0) {
          warnings.push(`${name}: the package was downloaded but no module could be read from it.`);
        }
        for (const mod of parsed.modules) {
          const kind = odcAssetKindFromType(pick(asset.type, asset.Type), name);
          modules.push({
            ...mod,
            key,
            platform: "ODC",
            kind,
            app: name,
            revision: revision ?? mod.revision,
            digest: digest ?? mod.digest,
            sourceKind: "odc-asset-repository",
            layer: odcLayerFor(kind),
          });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        warnings.push(`${name}: ${message}`);
        modules.push({
          ...emptyModule({
            key,
            name,
            platform: "ODC",
            kind: odcAssetKindFromType(pick(asset.type, asset.Type), name),
            layer: odcLayerFor(odcAssetKindFromType(pick(asset.type, asset.Type), name)),
            app: name,
            sourceKind: "odc-asset-repository",
          }),
          revision,
          extractionGaps: [
            {
              area: "source code",
              reason: message,
              remedy:
                "Publish the asset at least once, confirm the API Client has the Asset management permission, then sync again. Until then nothing inside this asset is audited.",
            },
          ],
        });
      }
    }

    return { portfolio: emptyPortfolio(profile, modules, envName), notes, warnings };
  },
};

import { assertSameOrigin, jsonError } from "@/lib/trace-hub/server";
import {
  CONNECTORS,
  connectorFor,
  forgetSecrets,
  loadProfiles,
  missingSecrets,
  normalizeHost,
  removeProfile,
  saveSecrets,
  secretSources,
  upsertProfile,
  vaultLocation,
} from "@/lib/trace-hub/connectors";
import type { ConnectionProfile, ConnectorKind } from "@/lib/trace-hub/connectors";
import { forgetSignIn, signInStatus } from "@/lib/trace-hub/connectors/oauth-store";

function describe(profile: ConnectionProfile) {
  const connector = connectorFor(profile.kind);
  return {
    ...profile,
    connector: {
      label: connector.label,
      depth: connector.depth,
      credentialHelp: connector.credentialHelp
        ? {
            summary: connector.credentialHelp.summary,
            steps: connector.credentialHelp.steps,
            url: connector.credentialHelp.url?.({ host: profile.host }),
          }
        : undefined,
      signIn: connector.signIn,
    },
    secrets: secretSources(profile),
    missingSecrets: missingSecrets(profile),
    signInState: connector.signIn ? signInStatus(profile.id) : undefined,
  };
}

export async function GET(request: Request) {
  try {
    new URL(request.url);
    return Response.json({
      connectors: CONNECTORS.map((connector) => ({
        kind: connector.kind,
        label: connector.label,
        depth: connector.depth,
        requiredSecrets: connector.requiredSecrets,
        credentialHelp: connector.credentialHelp
          ? {
              summary: connector.credentialHelp.summary,
              steps: connector.credentialHelp.steps,
            }
          : undefined,
        signIn: connector.signIn,
      })),
      profiles: loadProfiles().map(describe),
      credentialStore: vaultLocation(),
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}

/**
 * Creates or updates a connection, and stores any credentials typed with it.
 *
 * The credential values go to the local credential file only; the profile itself
 * keeps nothing but variable names, and nothing secret is ever sent back out of
 * this route.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = (await request.json()) as Partial<ConnectionProfile> & {
      kind?: ConnectorKind;
      secrets?: Record<string, string>;
    };
    if (!body.kind) throw new Error("Pick a connector kind.");
    connectorFor(body.kind);

    const existing = loadProfiles().find((p) => p.id === body.id);
    const id = body.id ?? `${body.kind}-${Date.now().toString(36)}`;
    const host = normalizeHost(body.host);
    // Service Studio is addressed by its MCP endpoint, so a host typed into that
    // connector is turned into the endpoint rather than used as an API host.
    const mcpUrl =
      body.mcpUrl ??
      (body.kind === "o11-service-studio" && body.host
        ? /^https?:\/\//i.test(body.host.trim())
          ? body.host.trim()
          : `http://${host}${/:\d+/.test(host ?? "") ? "" : ":41820"}/mcp`
        : undefined);

    // ODC Studio is read from this machine, so what is typed into the same box
    // is a folder, not a host.
    const localPath =
      body.localPath ?? (body.kind === "odc-studio" && body.host ? body.host.trim() : undefined);

    const profile: ConnectionProfile = {
      id,
      kind: body.kind,
      label: body.label ?? host ?? body.kind,
      platform: body.platform ?? (body.kind.startsWith("odc") ? "ODC" : "O11"),
      host: body.kind === "o11-service-studio" || body.kind === "odc-studio" ? undefined : host,
      environment: body.environment,
      mcpUrl,
      localPath,
      secretEnv: body.secretEnv,
      include: body.include,
      portfolioId: body.portfolioId ?? existing?.portfolioId ?? id,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      lastSyncAt: existing?.lastSyncAt,
      lastSyncModules: existing?.lastSyncModules,
    };

    const profiles = upsertProfile(profile);
    if (body.secrets && Object.keys(body.secrets).length > 0) saveSecrets(id, body.secrets);

    return Response.json({ profiles: profiles.map(describe), credentialStore: vaultLocation() });
  } catch (error) {
    return jsonError(error);
  }
}

/** `scope=secrets` forgets the stored credentials and keeps the connection. */
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const params = new URL(request.url).searchParams;
    const id = params.get("id");
    if (!id) throw new Error("Name the connection to remove.");

    if (params.get("scope") === "secrets") {
      forgetSecrets(id);
      forgetSignIn(id);
      return Response.json({ profiles: loadProfiles().map(describe) });
    }

    forgetSecrets(id);
    forgetSignIn(id);
    return Response.json({ profiles: removeProfile(id).map(describe) });
  } catch (error) {
    return jsonError(error);
  }
}

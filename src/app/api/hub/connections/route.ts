import { assertSameOrigin, jsonError } from "@/lib/trace-hub/server";
import {
  CONNECTORS,
  connectorFor,
  loadProfiles,
  missingSecrets,
  removeProfile,
  upsertProfile,
} from "@/lib/trace-hub/connectors";
import type { ConnectionProfile, ConnectorKind } from "@/lib/trace-hub/connectors";

function describe(profile: ConnectionProfile) {
  const connector = connectorFor(profile.kind);
  return {
    ...profile,
    connector: { label: connector.label, depth: connector.depth },
    missingSecrets: missingSecrets(profile),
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
      })),
      profiles: loadProfiles().map(describe),
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = (await request.json()) as Partial<ConnectionProfile> & { kind?: ConnectorKind };
    if (!body.kind) throw new Error("Pick a connector kind.");
    connectorFor(body.kind);

    const existing = loadProfiles().find((p) => p.id === body.id);
    const profile: ConnectionProfile = {
      id: body.id ?? `${body.kind}-${Date.now().toString(36)}`,
      kind: body.kind,
      label: body.label ?? body.host ?? body.kind,
      platform: body.platform ?? (body.kind === "odc" ? "ODC" : "O11"),
      host: body.host,
      environment: body.environment,
      mcpUrl: body.mcpUrl,
      secretEnv: body.secretEnv,
      include: body.include,
      portfolioId: body.portfolioId ?? body.id ?? `${body.kind}-${Date.now().toString(36)}`,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      lastSyncAt: existing?.lastSyncAt,
      lastSyncModules: existing?.lastSyncModules,
    };
    return Response.json({ profiles: upsertProfile(profile).map(describe) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const id = new URL(request.url).searchParams.get("id");
    if (!id) throw new Error("Name the connection to remove.");
    return Response.json({ profiles: removeProfile(id).map(describe) });
  } catch (error) {
    return jsonError(error);
  }
}

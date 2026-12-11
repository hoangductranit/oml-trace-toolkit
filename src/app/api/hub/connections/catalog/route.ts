import { assertSameOrigin, jsonError } from "@/lib/trace-hub/server";
import { describeCatalog, loadProfiles, secretReader } from "@/lib/trace-hub/connectors";

/**
 * What a tenant's MCP catalog offers, and which lookup the hub matched to what.
 *
 * This is what makes a thin sync explainable: the tools are the tenant's to
 * name, so a module with no screens is usually a lookup the hub never found,
 * not an app with no screens. Nothing inside an app is read here.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = (await request.json()) as { id?: string };
    if (!body.id) throw new Error("Name the connection to inspect.");

    const profile = loadProfiles().find((p) => p.id === body.id);
    if (!profile) throw new Error(`No connection called ${body.id}.`);
    if (profile.kind !== "odc-mcp") {
      return Response.json(
        { error: `A ${profile.kind} connection has no MCP catalog to show.` },
        { status: 400 },
      );
    }

    const catalog = await describeCatalog(profile, { secret: secretReader(profile.id) });
    return Response.json(catalog);
  } catch (error) {
    return jsonError(error);
  }
}

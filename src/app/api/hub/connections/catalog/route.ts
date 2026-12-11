import { assertSameOrigin, jsonError } from "@/lib/trace-hub/server";
import {
  describeCatalog,
  describeStudio,
  loadProfiles,
  secretReader,
} from "@/lib/trace-hub/connectors";

/**
 * What an MCP server offers, and which lookup the hub matched to what.
 *
 * This is what makes a thin sync explainable: the tools are the server's to
 * name, so a module with no screens is usually a lookup the hub never found,
 * not an app with no screens. Both MCP connections answer here — an ODC tenant
 * and Service Studio on this machine — and neither reads anything inside an app.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = (await request.json()) as { id?: string };
    if (!body.id) throw new Error("Name the connection to inspect.");

    const profile = loadProfiles().find((p) => p.id === body.id);
    if (!profile) throw new Error(`No connection called ${body.id}.`);

    if (profile.kind === "o11-service-studio") {
      const studio = await describeStudio(profile, { secret: secretReader(profile.id) });
      const matched: Record<string, string> = {};
      for (const row of studio.open) {
        matched[row.name ?? row.tabId ?? "module"] = `${row.moduleType ?? "module"}${
          row.isSelected ? ", the tab in front of you" : ""
        }`;
      }
      return Response.json({
        host: studio.endpoint,
        tools: studio.tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          parameters: Object.keys(
            (tool.inputSchema as { properties?: Record<string, unknown> } | undefined)?.properties ??
              {},
          ),
        })),
        matched,
        missing: [],
      });
    }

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

import { assertSameOrigin, jsonError } from "@/lib/trace-hub/server";
import { listAssets, loadProfiles, missingSecrets } from "@/lib/trace-hub/connectors";

/**
 * What a connection could read, so the person can choose before anything is
 * read. This is deliberately the cheap call: names, keys and kinds, with none
 * of the contents, and it costs no AI tokens like every other read here.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = (await request.json()) as { id?: string };
    if (!body.id) throw new Error("Name the connection to list.");

    const profile = loadProfiles().find((p) => p.id === body.id);
    if (!profile) throw new Error(`No connection called ${body.id}.`);

    const missing = missingSecrets(profile);
    if (missing.length > 0) {
      return Response.json(
        {
          error: `This connection still needs ${missing.map((m) => m.env).join(", ")}.`,
          missingSecrets: missing,
        },
        { status: 412 },
      );
    }

    const catalog = await listAssets(profile);
    if (!catalog) {
      return Response.json({
        listable: false,
        assets: [],
        notes: [],
        warnings: [],
        hint: "This connection has no listing to offer, so name the modules you want read.",
      });
    }
    return Response.json({ listable: true, ...catalog });
  } catch (error) {
    return jsonError(error, 502);
  }
}

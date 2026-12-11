import { assertSameOrigin, jsonError } from "@/lib/trace-hub/server";
import {
  listAssets,
  listEnvironments,
  loadProfiles,
  missingSecrets,
} from "@/lib/trace-hub/connectors";

/**
 * What a connection could read, so the person can choose before anything is
 * read. This is deliberately the cheap call: names, keys and kinds, with none
 * of the contents, and it costs no AI tokens like every other read here.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = (await request.json()) as { id?: string; environment?: string };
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

    // Both halves of the picker, in one round trip: which environments this
    // connection could read, and what is in the chosen one.
    const [environments, catalog] = await Promise.all([
      listEnvironments(profile),
      listAssets(profile, body.environment),
    ]);

    if (!catalog) {
      return Response.json({
        listable: false,
        assets: [],
        notes: [],
        warnings: [],
        ...environments,
        hint: "This connection has no listing to offer, so name the modules you want read.",
      });
    }
    return Response.json({ listable: true, ...catalog, ...environments });
  } catch (error) {
    return jsonError(error, 502);
  }
}

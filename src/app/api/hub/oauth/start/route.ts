import { assertSameOrigin, jsonError } from "@/lib/trace-hub/server";
import { loadProfiles } from "@/lib/trace-hub/connectors";
import { hubPort, loopbackRedirect, startSignIn } from "@/lib/trace-hub/connectors/oauth-store";

/**
 * Begins a browser sign-in for one connection.
 *
 * Nothing secret is involved: the tenant registers the hub as a public client
 * for this one loopback callback, and the URL that comes back is the tenant's
 * own login page.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = (await request.json()) as { profileId?: string; port?: string };
    const profile = loadProfiles().find((p) => p.id === body.profileId);
    if (!profile) throw new Error("Name the connection to sign in.");
    if (!profile.host) throw new Error("This connection has no tenant host, so there is nothing to sign in to.");

    const port = body.port ?? hubPort(request.url);
    const started = await startSignIn({
      profileId: profile.id,
      host: profile.host,
      redirectUri: loopbackRedirect(port),
    });

    return Response.json({
      authorizeUrl: started.authorizeUrl,
      redirectUri: started.redirectUri,
      host: profile.host,
      /**
       * The hub is served through a proxy as often as not. When the browser
       * signing in is not on this machine, the callback cannot land, and the
       * person finishes by pasting the address they end up on.
       */
      pasteBack: new URL(request.url).hostname !== "127.0.0.1" && new URL(request.url).hostname !== "localhost",
    });
  } catch (error) {
    return jsonError(error);
  }
}

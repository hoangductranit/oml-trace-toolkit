import { assertSameOrigin, jsonError } from "@/lib/trace-hub/server";
import { loadProfiles } from "@/lib/trace-hub/connectors";
import { completeSignIn, forgetSignIn, signInStatus } from "@/lib/trace-hub/connectors/oauth-store";

/** The signed-in state of every connection, with no token in the answer. */
export async function GET() {
  try {
    return Response.json({
      signIns: Object.fromEntries(loadProfiles().map((profile) => [profile.id, signInStatus(profile.id)])),
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}

/**
 * Finishes a sign-in from an address pasted back by hand.
 *
 * This is the path for a hub that is not on the machine doing the sign-in: the
 * callback cannot reach a loopback port on another machine, so the code arrives
 * in the address bar and comes back through here.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = (await request.json()) as { profileId?: string; callback?: string };
    if (!body.profileId) throw new Error("Name the connection to finish signing in.");
    if (!body.callback) throw new Error("Paste the address the browser landed on, or the code it carries.");

    const signIn = await completeSignIn(body.profileId, body.callback);
    return Response.json({
      host: signIn.host,
      signedInAt: signIn.signedInAt,
      status: signInStatus(body.profileId),
    });
  } catch (error) {
    return jsonError(error);
  }
}

/** Signs a connection out and drops its tokens from disk. */
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const id = new URL(request.url).searchParams.get("id");
    if (!id) throw new Error("Name the connection to sign out.");
    forgetSignIn(id);
    return Response.json({ status: signInStatus(id) });
  } catch (error) {
    return jsonError(error);
  }
}

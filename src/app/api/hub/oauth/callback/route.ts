import { completeSignIn, pendingByState } from "@/lib/trace-hub/connectors/oauth-store";

/**
 * Where the tenant sends the browser back after a sign-in.
 *
 * This is a top-level navigation the browser performs, not a call from the
 * hub's own pages, so there is no same-origin check to make here: the request
 * carries nothing but a single-use code and the `state` that has to match a
 * sign-in this hub started. A code for an unknown `state` is refused.
 *
 * It answers with a small page rather than JSON, because a person is looking at
 * it.
 */
function page(title: string, body: string, ok: boolean): Response {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8" />
<title>${title}</title>
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  :root { color-scheme: light dark; }
  body { font: 15px/1.6 ui-sans-serif, system-ui, sans-serif; margin: 0; display: grid; place-items: center; min-height: 100vh; padding: 2rem; }
  main { max-width: 34rem; }
  h1 { font-size: 1.15rem; margin: 0 0 .5rem; }
  p { margin: 0 0 .75rem; color: #52525b; }
  .mark { font-size: 1.6rem; line-height: 1; margin-bottom: .75rem; color: ${ok ? "#16a34a" : "#dc2626"}; }
</style></head>
<body><main><div class="mark">${ok ? "&#10003;" : "&#10007;"}</div><h1>${title}</h1>${body}</main></body></html>`,
    { status: ok ? 200 : 400, headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const error = params.get("error");
  const state = params.get("state");
  const code = params.get("code");

  if (error) {
    return page(
      "The tenant refused the sign-in",
      `<p>${params.get("error_description") ?? error}</p><p>Nothing was stored. Start the sign-in again from the hub.</p>`,
      false,
    );
  }
  if (!code || !state) {
    return page("That address carries no sign-in code", "<p>Start the sign-in again from the hub.</p>", false);
  }

  const match = pendingByState(state);
  if (!match) {
    return page(
      "This code does not belong to a sign-in the hub started",
      "<p>It may have been used already, or the hub may have been restarted. Start the sign-in again.</p>",
      false,
    );
  }

  try {
    const signIn = await completeSignIn(match.profileId, request.url);
    return page(
      `Signed in to ${signIn.host}`,
      "<p>The hub holds the connection now and renews it on its own. You can close this tab and sync from the Sync tab.</p>",
      true,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const hint = (err as { hint?: string }).hint;
    return page("The sign-in could not be completed", `<p>${message}</p>${hint ? `<p>${hint}</p>` : ""}`, false);
  }
}

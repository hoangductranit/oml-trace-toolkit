import { assertSameOrigin, hubDb, jsonError } from "@/lib/trace-hub/server";
import { indexPortfolio, writeFindings } from "@/lib/trace-hub/db/indexer";
import { setActivePortfolio } from "@/lib/trace-hub/db/queries";
import { loadProfiles, missingSecrets, syncProfile } from "@/lib/trace-hub/connectors";
import { analyzePortfolio } from "@/lib/trace-hub/analyzer";

/**
 * Runs one connector and folds the result into the cache. This is the only place
 * in the web app that talks to an OutSystems environment, and it reads its
 * credentials from the process environment at the moment of the call.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = (await request.json()) as {
      id?: string;
      include?: string[];
      withDependencies?: boolean;
      includeMatch?: "exact" | "substring";
      environment?: string;
      rememberEnvironment?: boolean;
      mode?: "delta" | "replace";
    };
    if (!body.id) throw new Error("Name the connection to sync.");

    const profile = loadProfiles().find((p) => p.id === body.id);
    if (!profile) throw new Error(`No connection called ${body.id}.`);

    const missing = missingSecrets(profile);
    if (missing.length > 0) {
      return Response.json(
        {
          error: `This connection still needs ${missing.map((m) => m.env).join(", ")}.`,
          hint: "Type them into the connection's Credentials panel, which stores them locally for later syncs, or export them as environment variables in the shell that starts the hub. An environment variable always wins over a stored value.",
          missingSecrets: missing,
        },
        { status: 412 },
      );
    }

    const progress: string[] = [];
    const include = (body.include ?? profile.include)?.filter((name) => name.trim().length > 0);
    const result = await syncProfile(profile, {
      include,
      withDependencies: body.withDependencies ?? false,
      includeMatch: body.includeMatch ?? "exact",
      environment: body.environment,
      rememberEnvironment: body.rememberEnvironment ?? true,
      onProgress: (message) => progress.push(message),
    });

    const db = hubDb();
    const indexed = indexPortfolio(db, result.portfolio, body.mode ?? "delta");
    setActivePortfolio(db, result.portfolio.id);
    const analysis = analyzePortfolio(result.portfolio);
    writeFindings(db, result.portfolio.id, analysis.findings);

    return Response.json({
      ...indexed,
      progress,
      warnings: result.warnings,
      findings: analysis.findings.length,
      bySeverity: analysis.bySeverity,
      portfolio: {
        id: result.portfolio.id,
        name: result.portfolio.name,
        stage: result.portfolio.environment?.stage,
      },
    });
  } catch (error) {
    return jsonError(error, 502);
  }
}

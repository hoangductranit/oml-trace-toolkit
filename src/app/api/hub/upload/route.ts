import { assertSameOrigin, hubDb, jsonError } from "@/lib/trace-hub/server";
import { indexPortfolio, writeFindings } from "@/lib/trace-hub/db/indexer";
import { activePortfolioId, loadPortfolio, setActivePortfolio } from "@/lib/trace-hub/db/queries";
import { DEMO_PORTFOLIO_ID } from "@/lib/trace-hub/demo/portfolio";
import { applyImportPolicy, parseFile } from "@/lib/trace-hub/parsers";
import { PROBE_SIZE_LIMIT, probeContainer } from "@/lib/trace-hub/parsers/probe";
import { analyzePortfolio } from "@/lib/trace-hub/analyzer";
import type { OmlModule, Platform, Portfolio } from "@/lib/trace-hub/types";

const MAX_BYTES = 200 * 1024 * 1024;

/**
 * Offline import: a module export, an application package, a model XML or a hub
 * snapshot. The file is parsed in memory and never written to disk, so nothing
 * from a customer environment is left behind in the repository.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const form = await request.formData();
    const files = form.getAll("files").filter((entry): entry is File => entry instanceof File);
    if (files.length === 0) throw new Error("Choose at least one file to import.");

    const platform = (form.get("platform") as Platform | null) ?? undefined;
    const app = (form.get("app") as string | null) ?? undefined;
    // Which environment the file was exported from. A file cannot say this —
    // there is nothing in an .oml that names the environment it came out of —
    // so it is recorded as what it is: the person's own word.
    const environment = ((form.get("environment") as string | null) ?? "").trim() || undefined;
    const db = hubDb();
    // Imported files get a portfolio of their own rather than joining the demo
    // one, so removing them later leaves nothing of theirs behind and the sample
    // data never reads as a leftover of your own upload.
    const active = activePortfolioId(db);
    const portfolioId =
      (form.get("portfolio") as string | null) ??
      (active && active !== DEMO_PORTFOLIO_ID ? active : "local");
    const existing = loadPortfolio(db, portfolioId);

    // Dropped files are ODC assets unless the caller says otherwise; a
    // traditional OutSystems 11 module is read through Service Studio instead.
    // Declaring the platform is itself the decision: ODC means take my word for
    // it, O11 means import it as a shell knowing what the file cannot give.
    const allowTraditional = form.get("allowTraditional") === "1" || platform === "O11";

    const modules: OmlModule[] = existing ? [...existing.modules] : [];
    const notes: string[] = [];
    const rejected: { module: string; platform: string; reason: string }[] = [];
    let snapshot: Portfolio | undefined;

    for (const file of files) {
      if (file.size > MAX_BYTES) {
        notes.push(`${file.name}: skipped, larger than ${MAX_BYTES / 1024 / 1024} MB.`);
        continue;
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      const parsed = parseFile(bytes, {
        fileName: file.name,
        platform,
        app,
      });
      notes.push(...parsed.notes);
      // Nothing readable came out, so ask the Python probe what the container
      // actually is before anyone has to guess.
      if (parsed.modules.every((mod) => mod.screens.length + mod.actions.length + mod.entities.length === 0)) {
        const report = probeContainer(bytes, file.name);
        if (report) {
          notes.push(`${file.name}: container probe — ${report.verdict}.`);
          for (const stream of report.readableStreams.slice(0, 5)) {
            notes.push(
              `  readable stream: ${stream.method} at offset ${stream.offset}, ${stream.bytes} bytes` +
                (stream.root ? `, root <${stream.root}>` : ""),
            );
          }
          if (report.namesInTheClear.length > 0) {
            notes.push(
              `  names stored in the clear: ${report.namesInTheClear.slice(0, 12).join(", ")}`,
            );
          }
          notes.push(...report.advice.map((line) => `  ${line}`));
        } else if (bytes.length > PROBE_SIZE_LIMIT) {
          notes.push(
            `${file.name}: too large to probe during an upload. Run \`hub probe "${file.name}"\` ` +
              `locally for the container's structure.`,
          );
        }
      }

      const decision = applyImportPolicy(parsed, { allowTraditional });
      notes.push(...decision.notes, ...decision.rejected.map((entry) => entry.reason));
      rejected.push(...decision.rejected);
      if (parsed.portfolio) snapshot = parsed.portfolio;
      for (const mod of decision.accepted) {
        const index = modules.findIndex((m) => m.name.toLowerCase() === mod.name.toLowerCase());
        if (index >= 0) modules[index] = mod;
        else modules.push(mod);
      }
    }

    if (modules.length === 0) {
      return Response.json({ notes, rejected, modules: 0, findings: 0, aiTokensUsed: 0 });
    }

    const inherited = snapshot?.environment ?? existing?.environment;
    const portfolio: Portfolio = {
      id: portfolioId,
      name: snapshot?.name ?? existing?.name ?? "Imported modules",
      syncedAt: new Date().toISOString(),
      environment: environment
        ? {
            platform: inherited?.platform ?? platform ?? "ODC",
            host: inherited?.host,
            stage: environment,
          }
        : inherited,
      modules,
    };
    if (environment) {
      notes.push(`Recorded as exported from ${environment}, on your word: the file does not say.`);
    }
    const indexed = indexPortfolio(db, portfolio, "replace");
    setActivePortfolio(db, portfolioId);
    const analysis = analyzePortfolio(portfolio);
    writeFindings(db, portfolioId, analysis.findings);

    return Response.json({
      ...indexed,
      notes,
      rejected,
      modules: portfolio.modules.length,
      findings: analysis.findings.length,
      bySeverity: analysis.bySeverity,
    });
  } catch (error) {
    return jsonError(error);
  }
}

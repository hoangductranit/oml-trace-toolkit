import "server-only";
import { dbExists, getMeta, openDb, setMeta, type Db } from "./db/connection";
import { indexPortfolio, writeFindings } from "./db/indexer";
import { loadPortfolio } from "./db/queries";
import { demoPortfolio } from "./demo/portfolio";
import { analyzePortfolio } from "./analyzer";
import type { Portfolio } from "./types";

/**
 * Server-side access to the local cache.
 *
 * The hub is a local tool, so there is no database server and no connection
 * pool: one SQLite file, opened once per process. The first run seeds the demo
 * portfolio, so the UI is never an empty shell waiting for a sync.
 */
let seeded = false;

export function hubDb(): Db {
  const fresh = !dbExists();
  const db = openDb();

  // Once the cache has been cleared on purpose, an empty hub is the answer the
  // user asked for: re-seeding the demo here would put data back on every tab a
  // moment after they emptied it.
  if (fresh && !seeded && !getMeta(db, "cleared_at")) {
    seeded = true;
    seedDemo(db);
  }
  return db;
}

/** Loads the sample portfolio, on a first run or when the user asks for it back. */
export function seedDemo(db: Db): Portfolio {
  const portfolio = demoPortfolio();
  db.prepare("DELETE FROM hub_meta WHERE key = 'cleared_at'").run();
  indexPortfolio(db, portfolio, "replace");
  setMeta(db, "active_portfolio", portfolio.id);
  writeFindings(db, portfolio.id, analyzePortfolio(portfolio).findings);
  return portfolio;
}

export function portfolioOrThrow(db: Db, id?: string): Portfolio {
  const portfolio = loadPortfolio(db, id);
  if (!portfolio) {
    throw new Error(
      "The local cache holds no portfolio. Import a module export, or sync an environment, from the Sync tab.",
    );
  }
  return portfolio;
}

export function jsonError(error: unknown, status = 400): Response {
  const message = error instanceof Error ? error.message : String(error);
  const hint = (error as { hint?: string }).hint;
  return Response.json({ error: message, hint }, { status });
}

/**
 * A state-changing request must come from the hub's own pages.
 *
 * `Sec-Fetch-Site` is set by the browser and cannot be forged by a cross-site
 * page, so this blocks a drive-by POST without breaking a non-browser client
 * (curl, the CLI) that sends no such header at all.
 */
export function assertSameOrigin(request: Request): void {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    throw new Error("This request did not come from the hub, so it was refused.");
  }
}

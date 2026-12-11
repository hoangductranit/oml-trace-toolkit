import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Exercises the CLI the way a developer does, against a throwaway cache, so the
 * commands an AI agent is told to call are covered rather than assumed.
 */
const hubDir = fs.mkdtempSync(path.join(os.tmpdir(), "trace-hub-cli-"));
const env = { ...process.env, TRACE_HUB_DIR: hubDir, NO_COLOR: "1" };

function hub(...args: string[]): string {
  return execFileSync("npx", ["tsx", "cli/trace-hub.ts", ...args], {
    env,
    encoding: "utf8",
    timeout: 120_000,
  });
}

beforeAll(() => {
  hub("seed");
}, 180_000);

afterAll(() => {
  fs.rmSync(hubDir, { recursive: true, force: true });
});

describe("the command line", () => {
  it("seeds a cache a later command can read", () => {
    expect(fs.existsSync(path.join(hubDir, "trace-hub.db"))).toBe(true);
  });

  it("reports what it holds, and that it spent nothing", () => {
    const out = hub("status");
    expect(out).toMatch(/modules/);
    expect(out).toMatch(/0 spent/);
  });

  it("audits the cache offline", () => {
    const result = JSON.parse(hub("analyze", "--json")) as {
      findings: unknown[];
      aiTokensUsed: number;
    };
    expect(result.aiTokensUsed).toBe(0);
    expect(result.findings.length).toBeGreaterThan(50);
  });

  it("investigates an issue described in prose", () => {
    const result = JSON.parse(
      hub(
        "investigate",
        "Deleting a claim also removes the claimant and the delete button needs no role",
        "--json",
      ),
    ) as { suspects: { category: string }[]; aiTokensUsed: number };
    expect(result.aiTokensUsed).toBe(0);
    expect(result.suspects[0].category).toBe("Security");
  });

  it("searches the indexed model", () => {
    const hits = JSON.parse(hub("search", "innerHTML", "--json")) as unknown[];
    expect(hits.length).toBeGreaterThan(0);
  });

  it("traces a cross-module path", () => {
    expect(hub("trace", "Claims_CS.DeleteClaim")).toMatch(/Claims_UI\.ClaimList/);
  });

  it("lists every touch of an entity", () => {
    expect(hub("entity-touch", "Claimant")).toMatch(/Claims_CW|Claims_UI/);
  });

  it("says what it could not read", () => {
    expect(hub("gaps")).toMatch(/Claims_CS|ClaimsPortal/);
  });

  it("publishes its rule catalogue", () => {
    const rules = JSON.parse(hub("rules", "--json")) as { id: string }[];
    expect(rules.length).toBeGreaterThan(90);
  });

  it("refuses to clear the cache without --yes, then empties it", () => {
    let refused = "";
    try {
      hub("clear");
    } catch (error) {
      refused = String((error as { stderr?: string }).stderr ?? "");
    }
    expect(refused).toMatch(/--yes/);
    expect(JSON.parse(hub("status", "--json")).counts.modules).toBeGreaterThan(0);

    const cleared = JSON.parse(hub("clear", "--yes", "--json")) as {
      cleared: { modules: number; findings: number };
    };
    expect(cleared.cleared.modules).toBeGreaterThan(0);

    let afterwards = "";
    try {
      hub("status");
    } catch (error) {
      afterwards = String((error as { stderr?: string }).stderr ?? "");
    }
    expect(afterwards).toMatch(/no portfolio|empty/i);

    hub("seed");
  }, 180_000);

  it("exports a snapshot that can be imported again", () => {
    const file = path.join(hubDir, "snapshot.json");
    hub("export", "--out", file);
    expect(fs.existsSync(file)).toBe(true);
    const imported = JSON.parse(hub("import", file, "--json")) as { portfolioId: string };
    expect(imported.portfolioId).toBeTruthy();
  });
});

describe("the Python reader", () => {
  it("answers from the same cache without Node", () => {
    const out = execFileSync("python3", ["tools/trace_cli.py", "overview"], {
      env,
      encoding: "utf8",
      timeout: 60_000,
    });
    const parsed = JSON.parse(out) as { modules: unknown[] };
    expect(parsed.modules.length).toBeGreaterThan(0);
  });
});

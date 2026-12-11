import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/**
 * The credential store is read through `hubDir()`, so each test points the hub
 * at its own directory and the real one is never touched.
 */
let dir: string;

async function vault() {
  return import("@/lib/trace-hub/connectors/vault");
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "hub-creds-"));
  process.env.TRACE_HUB_DIR = dir;
});

afterEach(() => {
  delete process.env.TRACE_HUB_DIR;
  delete process.env.ODC_CLIENT_ID;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("the local credential store", () => {
  it("keeps a typed credential for later syncs", async () => {
    const { saveSecrets, readStoredSecret, storedSecretNames } = await vault();
    saveSecrets("odc-1", { ODC_CLIENT_ID: "abc", ODC_CLIENT_SECRET: "shh" });
    expect(readStoredSecret("odc-1", "ODC_CLIENT_ID")).toBe("abc");
    expect(storedSecretNames("odc-1").sort()).toEqual(["ODC_CLIENT_ID", "ODC_CLIENT_SECRET"]);
  });

  it("writes the file owner-only, outside the repository", async () => {
    const { saveSecrets, vaultLocation } = await vault();
    saveSecrets("odc-1", { ODC_CLIENT_ID: "abc" });
    const file = vaultLocation();
    expect(file.startsWith(dir)).toBe(true);
    if (process.platform !== "win32") {
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    }
  });

  it("keeps one connection's credentials out of another's", async () => {
    const { saveSecrets, readStoredSecret } = await vault();
    saveSecrets("odc-1", { ODC_CLIENT_ID: "one" });
    saveSecrets("odc-2", { ODC_CLIENT_ID: "two" });
    expect(readStoredSecret("odc-1", "ODC_CLIENT_ID")).toBe("one");
    expect(readStoredSecret("odc-2", "ODC_CLIENT_ID")).toBe("two");
  });

  it("clears a value when it is saved empty, and forgets the whole set on request", async () => {
    const { saveSecrets, forgetSecrets, storedSecretNames } = await vault();
    saveSecrets("odc-1", { ODC_CLIENT_ID: "abc", ODC_CLIENT_SECRET: "shh" });
    saveSecrets("odc-1", { ODC_CLIENT_SECRET: "   " });
    expect(storedSecretNames("odc-1")).toEqual(["ODC_CLIENT_ID"]);
    forgetSecrets("odc-1");
    expect(storedSecretNames("odc-1")).toEqual([]);
  });
});

describe("where a sync looks for a credential", () => {
  const profile = {
    id: "odc-1",
    kind: "odc" as const,
    label: "ODC",
    platform: "ODC" as const,
    portfolioId: "odc-1",
    host: "mytenant.outsystems.dev",
    createdAt: new Date().toISOString(),
  };

  it("prefers an environment variable over the stored value", async () => {
    const { saveSecrets } = await vault();
    const { secretReader, secretSources } = await import("@/lib/trace-hub/connectors");
    saveSecrets("odc-1", { ODC_CLIENT_ID: "stored" });
    process.env.ODC_CLIENT_ID = "from-env";

    expect(secretReader("odc-1")("ODC_CLIENT_ID")).toBe("from-env");
    const sources = secretSources(profile);
    expect(sources.find((s) => s.env === "ODC_CLIENT_ID")?.source).toBe("environment");
  });

  it("reports each credential as stored, from the environment, or still missing", async () => {
    const { saveSecrets } = await vault();
    const { missingSecrets, secretSources } = await import("@/lib/trace-hub/connectors");
    saveSecrets("odc-1", { ODC_CLIENT_ID: "stored" });

    const sources = secretSources(profile);
    expect(sources.find((s) => s.env === "ODC_CLIENT_ID")?.source).toBe("stored");
    expect(sources.find((s) => s.env === "ODC_CLIENT_SECRET")?.source).toBe("missing");
    expect(missingSecrets(profile).map((s) => s.env)).toEqual(["ODC_CLIENT_SECRET"]);
  });

  it("asks for nothing when the connector needs no credential", async () => {
    const { missingSecrets } = await import("@/lib/trace-hub/connectors");
    expect(
      missingSecrets({
        ...profile,
        kind: "o11-service-studio",
        platform: "O11",
        mcpUrl: "http://127.0.0.1:19000/mcp",
      }),
    ).toEqual([]);
  });
});

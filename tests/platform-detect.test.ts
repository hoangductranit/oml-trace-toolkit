import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { applyImportPolicy, parseFile } from "@/lib/trace-hub/parsers";
import { inspectOmlBinary } from "@/lib/trace-hub/parsers/oml-binary";
import {
  classifyOml,
  odcAssetKind,
  odcAssetKindFromType,
} from "@/lib/trace-hub/parsers/platform-detect";

/** A container with a chosen header and, optionally, a readable fragment. */
function oml({ version, body }: { version?: string; body?: string }): Buffer {
  const parts = [Buffer.from(`OML\u0000${version ? `Version=${version}\u0000` : ""}`, "ascii")];
  if (body) parts.push(zlib.deflateSync(Buffer.from(body, "utf8")));
  parts.push(Buffer.alloc(128, 0x5f));
  return Buffer.concat(parts);
}

const odcBody =
  '<Module xmlns="http://www.outsystems.com/" Origin="ODCStudio">' +
  "<AgentDefinition Name=\"ClaimTriage\"/><AIModelConnection Name=\"Sonnet\"/></Module>";

describe("telling an ODC asset from a traditional module", () => {
  it("calls an 11.x platform version a traditional OutSystems 11 module", () => {
    const verdict = classifyOml(inspectOmlBinary(oml({ version: "11.0.415.100" })), "CareerSense_CW");
    expect(verdict.platform).toBe("O11");
    expect(verdict.evidence.join(" ")).toContain("11.0.415.100");
  });

  it("calls a file with ODC-only markers an ODC asset and names its kind", () => {
    const verdict = classifyOml(inspectOmlBinary(oml({ body: odcBody })), "ClaimTriage");
    expect(verdict.platform).toBe("ODC");
    expect(verdict.assetKind).toBe("ODCAgenticApp");
  });

  it("says it cannot tell rather than guessing, when nothing names a platform", () => {
    const verdict = classifyOml(inspectOmlBinary(oml({})), "Mystery");
    expect(verdict.platform).toBe("Unknown");
    expect(verdict.evidence[0]).toBeTruthy();
  });

  it("always explains itself", () => {
    for (const buf of [oml({ version: "11.26.1" }), oml({ body: odcBody }), oml({})]) {
      expect(classifyOml(inspectOmlBinary(buf), "Thing").evidence.length).toBeGreaterThan(0);
    }
  });
});

describe("the four ODC asset kinds", () => {
  it("reads an agentic app, a mobile library, a library and an app apart", () => {
    expect(odcAssetKind("ClaimAgent")).toBe("ODCAgenticApp");
    expect(odcAssetKind("Design", '<Asset Type="MobileLibrary"/>')).toBe("ODCMobileLibrary");
    expect(odcAssetKind("Claims_LIB")).toBe("ODCLibrary");
    expect(odcAssetKind("ClaimsMobile")).toBe("ODCMobileApp");
    expect(odcAssetKind("ClaimsPortal")).toBe("ODCApp");
  });

  it("maps the asset type the ODC portfolio API reports", () => {
    expect(odcAssetKindFromType("App", "ClaimsPortal")).toBe("ODCApp");
    expect(odcAssetKindFromType("MobileApp", "ClaimsField")).toBe("ODCMobileApp");
    expect(odcAssetKindFromType("AgentApp", "ClaimTriage")).toBe("ODCAgenticApp");
    expect(odcAssetKindFromType("LowCodeLibrary", "Shared")).toBe("ODCLibrary");
    expect(odcAssetKindFromType("MobileLibrary", "SharedMobile")).toBe("ODCMobileLibrary");
  });
});

describe("what a dropped file is allowed to add", () => {
  it("accepts an ODC asset and records its kind", () => {
    const parsed = parseFile(oml({ body: odcBody }), { fileName: "ClaimTriage.oml" });
    const decision = applyImportPolicy(parsed);
    expect(decision.accepted.map((mod) => mod.name)).toEqual(["ClaimTriage"]);
    expect(decision.accepted[0].kind).toBe("ODCAgenticApp");
    expect(decision.accepted[0].platform).toBe("ODC");
  });

  it("refuses a traditional OutSystems 11 module and says why", () => {
    const parsed = parseFile(oml({ version: "11.0.415.100" }), { fileName: "CareerSense_CW.oml" });
    const decision = applyImportPolicy(parsed);
    expect(decision.accepted).toEqual([]);
    expect(decision.rejected[0].platform).toBe("O11");
    expect(decision.rejected[0].reason).toContain("traditional OutSystems 11 module");
    expect(decision.notes.join(" ")).toContain("Service Studio");
  });

  it("refuses a file whose platform cannot be proved", () => {
    const decision = applyImportPolicy(parseFile(oml({}), { fileName: "Mystery.oml" }));
    expect(decision.accepted).toEqual([]);
    expect(decision.rejected[0].platform).toBe("Unknown");
  });

  it("refuses an OutSystems 11 application package", () => {
    const zip = Buffer.concat([Buffer.from("PK\u0003\u0004", "binary"), Buffer.alloc(64)]);
    const decision = applyImportPolicy(parseFile(zip, { fileName: "ClaimsApp.oap" }));
    expect(decision.accepted).toEqual([]);
  });

  it("takes the OutSystems 11 module when the import is told to", () => {
    const parsed = parseFile(oml({ version: "11.0.415.100" }), { fileName: "CareerSense_CW.oml" });
    const decision = applyImportPolicy(parsed, { allowTraditional: true });
    expect(decision.accepted.map((mod) => mod.name)).toEqual(["CareerSense_CW"]);
    expect(decision.rejected).toEqual([]);
  });

  it("never refuses a hub snapshot, which is the hub's own model", () => {
    const snapshot = Buffer.from(
      JSON.stringify({
        portfolio: {
          id: "p",
          name: "p",
          modules: [
            {
              key: "k",
              name: "Claims_UI",
              displayName: "Claims_UI",
              platform: "O11",
              kind: "Reactive",
              layer: "EndUser",
              sourceKind: "o11-service-studio-mcp",
              extractionGaps: [],
              dependencies: [],
              entities: [],
              structures: [],
              screens: [],
              actions: [],
              roles: [],
              restEndpoints: [],
              settings: [],
              codeFragments: [],
            },
          ],
        },
      }),
    );
    const decision = applyImportPolicy(parseFile(snapshot, { fileName: "snapshot.json" }));
    expect(decision.accepted.map((mod) => mod.name)).toEqual(["Claims_UI"]);
  });
});

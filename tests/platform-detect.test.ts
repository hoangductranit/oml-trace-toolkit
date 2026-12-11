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

const o11Body =
  '<eSpace xmlns="http://www.outsystems.com/"><ExtensionReference Name="RichWidgets"/>' +
  '<WebScreen Name="Home"/></eSpace>';

const sharedBody = '<eSpace Name="Thing"><WebFlow Name="MainFlow"/><Entity Name="Claim"/></eSpace>';

describe("telling an ODC asset from a traditional module", () => {
  it("does not call a file OutSystems 11 just because its header reports an 11.x version", () => {
    // ODC's OML descends from the same model series, so this number names no
    // platform. Calling it traditional is the bug this guards.
    const verdict = classifyOml(inspectOmlBinary(oml({ version: "11.0.415.100" })), "MyOdcApp");
    expect(verdict.platform).toBe("Unknown");
    expect(verdict.evidence.join(" ")).toContain("11.0.415.100");
    expect(verdict.evidence.join(" ")).toContain("share a model series");
  });

  it("does not call a file OutSystems 11 for saying eSpace, which both platforms say", () => {
    const verdict = classifyOml(inspectOmlBinary(oml({ body: sharedBody })), "MyOdcApp");
    expect(verdict.platform).toBe("Unknown");
    expect(verdict.evidence.join(" ")).toMatch(/both ODC and OutSystems 11 use/);
  });

  it("calls a file OutSystems 11 on markers only OutSystems 11 has", () => {
    const verdict = classifyOml(inspectOmlBinary(oml({ body: o11Body })), "CareerSense_CW");
    expect(verdict.platform).toBe("O11");
    expect(verdict.evidence.join(" ")).toMatch(/RichWidgets|WebScreen|ExtensionReference/);
  });

  it("will not pick a side when a file carries markers of both", () => {
    const verdict = classifyOml(
      inspectOmlBinary(oml({ body: `${odcBody}${o11Body}` })),
      "Confusing",
    );
    expect(verdict.platform).toBe("Unknown");
    expect(verdict.evidence.join(" ")).toContain("at once");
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

  it("refuses an OutSystems 11 module and says why", () => {
    const parsed = parseFile(oml({ body: o11Body }), { fileName: "CareerSense_CW.oml" });
    const decision = applyImportPolicy(parsed);
    expect(decision.accepted).toEqual([]);
    expect(decision.rejected[0].platform).toBe("O11");
    expect(decision.rejected[0].reason).toContain("reads as an OutSystems 11 module");
    expect(decision.notes.join(" ")).toContain("Service Studio");
  });

  it("says it cannot prove an unreadable file, rather than calling it OutSystems 11", () => {
    const parsed = parseFile(oml({ version: "11.0.415.100" }), { fileName: "MyOdcApp.oml" });
    const decision = applyImportPolicy(parsed);
    expect(decision.rejected[0].platform).toBe("Unknown");
    expect(decision.rejected[0].reason).toContain("does not say which platform it is from");
    expect(decision.rejected[0].reason).not.toContain("is an OutSystems 11 module");
    expect(decision.notes.join(" ")).toContain("set \"These files are\" to ODC");
  });

  it("takes your word that an unprovable file is an ODC asset", () => {
    const parsed = parseFile(oml({ version: "11.0.415.100" }), {
      fileName: "ClaimsPortal.oml",
      platform: "ODC",
    });
    const decision = applyImportPolicy(parsed);
    expect(decision.rejected).toEqual([]);
    expect(decision.accepted[0].platform).toBe("ODC");
    expect(decision.accepted[0].kind).toBe("ODCApp");
    expect(decision.accepted[0].layer).toBe("App");
    const verdict = parsed.verdicts[0].verdict;
    expect(verdict.evidence[0]).toContain("you told the hub");
    expect(verdict.evidence[1]).toContain("unprovable");
  });

  it("declaring ODC on a library file reads its kind from the name", () => {
    const parsed = parseFile(oml({}), { fileName: "ClaimsShared_LIB.oml", platform: "ODC" });
    expect(applyImportPolicy(parsed).accepted[0].kind).toBe("ODCLibrary");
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
    const parsed = parseFile(oml({ body: o11Body }), { fileName: "CareerSense_CW.oml" });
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

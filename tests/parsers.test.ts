import { describe, expect, it } from "vitest";
import { detectFormat, parseFile } from "@/lib/trace-hub/parsers";
import { inspectOmlBinary } from "@/lib/trace-hub/parsers/oml-binary";
import { inferLayerFromName } from "@/lib/trace-hub/parsers/module-shell";
import { demoPortfolio } from "@/lib/trace-hub/demo/portfolio";
import { withDerivedCodeFragments } from "@/lib/trace-hub/model";

/** Enough of an .oml to exercise the header path without shipping a real one. */
function fakeOml(): Buffer {
  const header = Buffer.from("OML\u0000", "ascii");
  const version = Buffer.from("Version=11.26.1\u0000", "ascii");
  const body = Buffer.alloc(512, 7);
  return Buffer.concat([header, version, body]);
}

describe("telling the formats apart", () => {
  it("recognises a module export by its magic bytes, not its name", () => {
    expect(detectFormat("Anything.bin", fakeOml())).toBe("oml");
  });

  it("recognises an application package as a zip", () => {
    const zip = Buffer.concat([Buffer.from("PK\u0003\u0004", "binary"), Buffer.alloc(64)]);
    expect(detectFormat("MyApp.oap", zip)).toBe("zip");
  });

  it("recognises model XML and a hub snapshot", () => {
    expect(detectFormat("model.xml", Buffer.from("<?xml version=\"1.0\"?><Module/>"))).toBe("xml");
    expect(detectFormat("snapshot.json", Buffer.from('{"modules":[]}'))).toBe("json");
  });
});

describe("reading an encrypted module export", () => {
  const parsed = parseFile(fakeOml(), { fileName: "Claims_CS.oml", platform: "O11" });

  it("still produces a module rather than failing", () => {
    expect(parsed.modules).toHaveLength(1);
    expect(parsed.modules[0].name).toBe("Claims_CS");
  });

  it("records what it could not read instead of inventing it", () => {
    const [module] = parsed.modules;
    expect(module.extractionGaps.length).toBeGreaterThan(0);
    expect(module.extractionGaps[0].remedy).toBeTruthy();
    expect(module.entities).toEqual([]);
  });

  it("reports the platform version it found in the header", () => {
    expect(inspectOmlBinary(fakeOml()).versionHint).toMatch(/11\./);
  });
});

describe("reading a hub snapshot back", () => {
  it("round-trips a portfolio through JSON without losing elements", () => {
    const portfolio = demoPortfolio();
    const parsed = parseFile(Buffer.from(JSON.stringify(portfolio)), { fileName: "snapshot.json" });
    expect(parsed.portfolio?.id).toBe(portfolio.id);
    expect(parsed.modules.map((m) => m.name).sort()).toEqual(
      portfolio.modules.map((m) => m.name).sort(),
    );
    const cs = parsed.modules.find((m) => m.name === "Claims_CS");
    expect(cs?.entities.map((entity) => entity.name)).toContain("Claim");
  });
});

describe("the module naming conventions", () => {
  it("reads the house layer out of a module suffix", () => {
    expect(inferLayerFromName("Claims_UI")).toBe("EndUser");
    expect(inferLayerFromName("Claims_CW")).toBe("Orchestration");
    expect(inferLayerFromName("Claims_CS")).toBe("Core");
    expect(inferLayerFromName("Claims_IS")).toBe("Foundation");
    expect(inferLayerFromName("Claims_TH")).toBe("Theme");
    expect(inferLayerFromName("SomethingElse")).toBe("Unknown");
  });
});

describe("normalising a module", () => {
  it("mirrors SQL and JavaScript written inside a flow into the searchable fragments", () => {
    const module = demoPortfolio().modules.find((m) => m.name === "Claims_UI")!;
    const normalised = withDerivedCodeFragments({ ...module, codeFragments: [] });
    const languages = new Set(normalised.codeFragments.map((fragment) => fragment.lang));
    expect(languages).toContain("javascript");
  });
});

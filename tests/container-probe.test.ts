import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { inspectOmlBinary } from "@/lib/trace-hub/parsers/oml-binary";

/**
 * Two readers, one question: what is inside this container.
 *
 * A module written with a header-less deflate stream used to come back as
 * "encrypted", because the scan only looked for the zlib and gzip magic. These
 * pin the raw-deflate path, the embedded-zip path, and the honesty of the gap
 * on a payload that really is ciphertext.
 */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oml-probe-test-"));

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const HEADER = Buffer.from("OML\u0000Version=11.0.415.100\u0000ModuleName=KidStart\u0000", "latin1");
const MODEL =
  '<eSpace xmlns="http://www.outsystems.com/"><Entity Name="Child"/>' +
  '<Screen Name="Enrol"/></eSpace>';

function rawDeflate(text: string): Buffer {
  const stream = zlib.deflateRawSync(Buffer.from(text.repeat(4), "utf8"));
  return Buffer.concat([HEADER, stream, Buffer.alloc(16)]);
}

function write(name: string, bytes: Buffer): string {
  const file = path.join(dir, name);
  fs.writeFileSync(file, bytes);
  return file;
}

function probe(file: string): {
  verdict: string;
  looks_encrypted: boolean;
  payload_entropy: number;
  streams: { method: string; root?: string | null }[];
} {
  const out = execFileSync("python3", ["tools/oml_probe.py", file, "--json"], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  return JSON.parse(out);
}

describe("the TypeScript reader", () => {
  it("reads a header-less deflate stream, which a magic scan cannot find", () => {
    const inspection = inspectOmlBinary(rawDeflate(MODEL));
    expect(inspection.fragments.length).toBeGreaterThan(0);
    expect(inspection.fragments[0].text).toContain("Entity");
    expect(inspection.gaps.some((gap) => gap.area === "model fragments")).toBe(false);
  });

  it("reads a zip that starts past the header", () => {
    // A minimal zip, built by the platform tooling's own format, placed after
    // the OML header the way a container with an embedded archive would.
    const zipFile = path.join(dir, "inner.zip");
    const xml = path.join(dir, "model.xml");
    fs.writeFileSync(xml, MODEL);
    execFileSync("zip", ["-j", "-q", zipFile, xml]);
    const inspection = inspectOmlBinary(
      Buffer.concat([HEADER, fs.readFileSync(zipFile)]),
    );
    expect(inspection.fragments.length).toBeGreaterThan(0);
  });

  it("says a ciphertext payload is encrypted, and measures it", () => {
    const inspection = inspectOmlBinary(Buffer.concat([HEADER, crypto.randomBytes(8192)]));
    const gap = inspection.gaps.find((entry) => entry.area === "model fragments");
    expect(gap).toBeTruthy();
    expect(gap!.reason).toContain("encrypted");
    expect(gap!.reason).toMatch(/bits of entropy per byte/);
    expect(gap!.reason).toMatch(/raw deflate at \d+ candidate offsets/);
    expect(gap!.remedy).toContain("in any language");
  });
});

describe("the Python container probe", () => {
  it("finds the stream the model is in, with its method and offset", () => {
    const report = probe(write("RawDeflate.oml", rawDeflate(MODEL)));
    expect(report.verdict).toContain("readable");
    expect(report.streams.some((stream) => stream.method === "raw-deflate")).toBe(true);
    expect(report.streams.some((stream) => stream.root === "eSpace")).toBe(true);
    expect(report.looks_encrypted).toBe(false);
  });

  it("calls a random payload encrypted and says no language can help", () => {
    const report = probe(
      write("Encrypted.oml", Buffer.concat([HEADER, crypto.randomBytes(16_384)])),
    );
    expect(report.looks_encrypted).toBe(true);
    expect(report.payload_entropy).toBeGreaterThan(7.5);
    expect(report.verdict).toContain("encrypted");
    expect(report.streams.filter((stream) => stream.root)).toEqual([]);
  });

  it("keeps a structured payload apart from an encrypted one", () => {
    const flat = Buffer.alloc(8192, 0x41);
    const report = probe(write("Flat.oml", Buffer.concat([HEADER, flat])));
    expect(report.looks_encrypted).toBe(false);
    expect(report.payload_entropy).toBeLessThan(1);
  });
});

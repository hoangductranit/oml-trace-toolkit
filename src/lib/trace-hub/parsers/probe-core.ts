import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Runs the Python container probe on bytes the TypeScript reader could not open.
 *
 * The two readers answer different questions. The TypeScript one parses a model
 * it recognises; this one pulls the container apart and says what it is made of
 * — which streams expand under zlib, raw deflate, gzip, bzip2, lzma or zip, and
 * whether the payload's entropy means "encrypted" or "a layout I don't know".
 * That is the difference between telling someone their file is encrypted and
 * having measured it.
 *
 * The bytes go to a private temp file because a subprocess cannot be handed a
 * buffer, and the file is deleted in a `finally` whatever happens. Nothing is
 * written inside the repository and nothing leaves the machine.
 *
 * This module carries no `server-only` guard so the CLI and the connectors can
 * use it; `probe.ts` is the guarded door for anything a page might import.
 */
export interface ProbeResult {
  verdict: string;
  advice: string[];
  entropy: number;
  looksEncrypted: boolean;
  readableStreams: { method: string; offset: number; bytes: number; root?: string }[];
  namesInTheClear: string[];
}

interface ProbeJson {
  payload_entropy: number;
  looks_encrypted: boolean;
  verdict: string;
  advice: string[];
  names: string[];
  streams: { method: string; offset: number; raw_bytes: number; root?: string | null }[];
}

/**
 * Above this, the sweep is slower than a web request should be. A larger file
 * is probed from the command line instead, where waiting is the user's choice.
 */
export const PROBE_SIZE_LIMIT = 3 * 1024 * 1024;

export function probeContainer(bytes: Buffer, fileName: string): ProbeResult | undefined {
  const script = path.join(process.cwd(), "tools", "oml_probe.py");
  if (!fs.existsSync(script)) return undefined;
  if (bytes.length > PROBE_SIZE_LIMIT) return undefined;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oml-probe-"));
  const target = path.join(dir, path.basename(fileName).replace(/[^\w.-]/g, "_") || "module.oml");

  try {
    fs.writeFileSync(target, bytes, { mode: 0o600 });
    const out = execFileSync("python3", [script, target, "--json"], {
      encoding: "utf8",
      timeout: 120_000,
      maxBuffer: 16 * 1024 * 1024,
    });
    const parsed = JSON.parse(out) as ProbeJson;
    return {
      verdict: parsed.verdict,
      advice: parsed.advice ?? [],
      entropy: parsed.payload_entropy,
      looksEncrypted: parsed.looks_encrypted,
      readableStreams: (parsed.streams ?? []).map((stream) => ({
        method: stream.method,
        offset: stream.offset,
        bytes: stream.raw_bytes,
        root: stream.root ?? undefined,
      })),
      namesInTheClear: parsed.names ?? [],
    };
  } catch {
    // No Python, or the probe itself failed: the import carries on without it.
    return undefined;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

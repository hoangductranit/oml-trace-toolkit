import crypto from "node:crypto";
import zlib from "node:zlib";
import type { ExtractionGap, ModuleKind, OmlModule, Platform } from "../types";
import { looksLikeXml } from "./xml";
import { readZip } from "./zip";
import { emptyModule, inferKindFromName, inferLayerFromName, odcLayerFor } from "./module-shell";
import { buildModuleFromFragments } from "./oml-fragments";

/**
 * `.oml` is not a ZIP and not plain XML.
 *
 * The file starts with the ASCII magic `OML`, and the model inside is a set of
 * compressed fragments (`UserActions.xml`, and dozens of others), parts of which
 * are base64-wrapped or encrypted. OutSystems does not publish the layout, and the
 * Forge components that used to expand it (OML2XML, OML Utilities) were withdrawn.
 *
 * So this reader is deliberately honest: it verifies the magic, reads whatever
 * header and fragment text it can decompress, and records an extraction gap for
 * whatever it cannot. It never guesses a model it did not read. For full
 * node-level depth the hub asks you to sync through Service Studio's MCP server
 * or to import a generated-source package instead.
 */
export const OML_MAGIC = "OML";

export interface OmlFragment {
  name: string;
  text: string;
  /** Offset the fragment was recovered from, useful when reporting gaps. */
  offset: number;
}

export interface OmlInspection {
  magicOk: boolean;
  byteLength: number;
  digest: string;
  headerText?: string;
  platformHint?: Platform;
  versionHint?: string;
  fragments: OmlFragment[];
  /** Printable strings recovered from the undecoded remainder. */
  strings: string[];
  gaps: ExtractionGap[];
}

const ZLIB_HEADERS = [0x78_01, 0x78_5e, 0x78_9c, 0x78_da];
const GZIP_HEADER = 0x1f_8b;

/**
 * A fragment stream is followed by the rest of the file, and it can itself be
 * truncated, so a strict inflate fails on both. `Z_SYNC_FLUSH` returns whatever
 * decoded cleanly and ignores what follows, which is the only way to read a
 * stream out of the middle of a container whose layout is not published.
 */
const TOLERANT = { finishFlush: zlib.constants.Z_SYNC_FLUSH } as const;

function tryInflate(buf: Buffer, offset: number): Buffer | undefined {
  const slice = buf.subarray(offset);
  const attempts = [
    () => zlib.inflateSync(slice, TOLERANT),
    () => zlib.gunzipSync(slice, TOLERANT),
    () => zlib.inflateRawSync(slice, TOLERANT),
  ];
  for (const attempt of attempts) {
    try {
      const out = attempt();
      if (out.length >= 32) return out;
    } catch {
      /* not a stream at this offset */
    }
  }
  return undefined;
}

/**
 * Raw deflate carries no header, so it cannot be found by scanning for one.
 *
 * This matters because .NET's own `DeflateStream` writes raw deflate, and a
 * container written with it looks encrypted to a reader that only looks for the
 * zlib and gzip magic. These are the offsets worth trying: the whole start of
 * the file, every 4-byte aligned position after it, and the byte just past each
 * run of printable text, since a stored name is usually followed by its stream.
 */
function rawDeflateCandidates(buf: Buffer, limit = 40_000): number[] {
  const offsets = new Set<number>();
  const head = Math.min(buf.length, 64 * 1024);
  for (let i = 3; i < head; i++) offsets.add(i);

  for (let i = head; i < buf.length - 8 && offsets.size < limit; i += 4) offsets.add(i);

  let run = 0;
  for (let i = 0; i < buf.length && offsets.size < limit; i++) {
    const byte = buf[i];
    const printable = byte >= 0x20 && byte <= 0x7e;
    if (printable) {
      run += 1;
      continue;
    }
    if (run >= 4) {
      for (const step of [0, 1, 2, 4, 5]) offsets.add(i + step);
    }
    run = 0;
  }
  return [...offsets].filter((offset) => offset > 2 && offset < buf.length - 8).slice(0, limit);
}

/**
 * Shannon entropy in bits per byte.
 *
 * Above about 7.5 the bytes are indistinguishable from random, which is what
 * encryption and already-compressed data both look like; well below it, the
 * payload is structured and a reader that found nothing has missed something.
 * Reporting this is the difference between "your model is encrypted" and "I
 * could not read it", and only one of those is honest without measuring.
 */
function entropyBitsPerByte(buf: Buffer): number {
  if (buf.length === 0) return 0;
  const counts = new Uint32Array(256);
  for (const byte of buf) counts[byte] += 1;
  let bits = 0;
  for (const count of counts) {
    if (count === 0) continue;
    const p = count / buf.length;
    bits -= p * Math.log2(p);
  }
  return bits;
}

/** Decodes as UTF-8, and as UTF-16LE when the bytes are clearly wide text. */
function decodeText(buf: Buffer): string {
  const utf8 = buf.toString("utf8");
  if (utf8.includes("<")) return utf8;
  const sample = buf.subarray(0, Math.min(buf.length, 256));
  let zeros = 0;
  for (let i = 1; i < sample.length; i += 2) if (sample[i] === 0) zeros += 1;
  if (zeros > sample.length / 4) return buf.toString("utf16le");
  return utf8;
}

/**
 * Model text is sometimes base64 inside the container. A long base64 run that
 * decodes to XML, or to a stream that inflates to XML, is worth following.
 */
function fromBase64Runs(strings: string[]): Buffer[] {
  const out: Buffer[] = [];
  for (const candidate of strings) {
    if (candidate.length < 256 || !/^[A-Za-z0-9+/=]+$/.test(candidate)) continue;
    const decoded = Buffer.from(candidate, "base64");
    if (decoded.length < 32) continue;
    const header = decoded.readUInt16BE(0);
    if (ZLIB_HEADERS.includes(header) || header === GZIP_HEADER) {
      const inflated = tryInflate(decoded, 0);
      if (inflated) out.push(inflated);
      continue;
    }
    if (decoded.includes("<")) out.push(decoded);
  }
  return out;
}

function printableStrings(buf: Buffer, min = 6, limit = 4000): string[] {
  const out: string[] = [];
  let current: number[] = [];
  for (const byte of buf) {
    if (byte >= 0x20 && byte <= 0x7e) {
      current.push(byte);
    } else {
      if (current.length >= min) out.push(Buffer.from(current).toString("latin1"));
      current = [];
      if (out.length >= limit) break;
    }
  }
  if (current.length >= min && out.length < limit) out.push(Buffer.from(current).toString("latin1"));
  return out;
}

/** Splits a decoded blob into the named fragments OutSystems stores it as. */
function splitFragments(text: string, offset: number): OmlFragment[] {
  const fragments: OmlFragment[] = [];
  const fragmentRe = /<([A-Za-z][\w.]*)\s+[^>]*?xmlns[^>]*?>[\s\S]*?<\/\1>/g;
  let m: RegExpExecArray | null;
  while ((m = fragmentRe.exec(text))) {
    fragments.push({ name: `${m[1]}.xml`, text: m[0], offset });
  }
  if (fragments.length === 0 && looksLikeXml(text)) {
    const root = /^\s*(?:<\?xml[^>]*\?>\s*)?<([A-Za-z][\w.]*)/.exec(text);
    fragments.push({ name: `${root?.[1] ?? "Fragment"}.xml`, text, offset });
  }
  return fragments;
}

export function inspectOmlBinary(buf: Buffer): OmlInspection {
  const magicOk = buf.subarray(0, 3).toString("latin1") === OML_MAGIC;
  const digest = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16);
  const gaps: ExtractionGap[] = [];
  const fragments: OmlFragment[] = [];

  const headerText = printableStrings(buf.subarray(0, 512), 4, 12).join(" ").trim() || undefined;
  const versionHint = /\b(1[01]\.\d+\.\d+(?:\.\d+)?)\b/.exec(headerText ?? "")?.[1];

  // Fragment streams are zlib-framed; scan for frame headers and decode each one.
  const seen = new Set<string>();
  let decodedBytes = 0;
  const collect = (text: string, offset: number) => {
    for (const fragment of splitFragments(text, offset)) {
      const key = `${fragment.name}:${fragment.text.length}`;
      if (seen.has(key)) continue;
      seen.add(key);
      fragments.push(fragment);
    }
  };

  for (let i = 3; i < buf.length - 2; i++) {
    const header = buf.readUInt16BE(i);
    if (!ZLIB_HEADERS.includes(header) && header !== GZIP_HEADER) continue;
    const decoded = tryInflate(buf, i);
    if (!decoded) continue;
    decodedBytes += decoded.length;
    const text = decodeText(decoded);
    if (!looksLikeXml(text) && !text.includes("<")) continue;
    collect(text, i);
    i += Math.max(1, Math.floor(decoded.length / 64));
  }

  const strings = printableStrings(buf).filter((s) => /[A-Za-z]{4}/.test(s));

  if (fragments.length === 0) {
    for (const decoded of fromBase64Runs(strings)) {
      decodedBytes += decoded.length;
      collect(decodeText(decoded), 0);
    }
  }

  // A header-less deflate stream is invisible to the scan above, so try the
  // positions one could start at before concluding the model is encrypted.
  if (fragments.length === 0) {
    for (const offset of rawDeflateCandidates(buf)) {
      let decoded: Buffer;
      try {
        decoded = zlib.inflateRawSync(buf.subarray(offset), TOLERANT);
      } catch {
        continue;
      }
      if (decoded.length < 64) continue;
      const text = decodeText(decoded);
      if (!text.includes("<")) continue;
      decodedBytes += decoded.length;
      collect(text, offset);
      if (fragments.length > 0) break;
    }
  }

  // Some exports are a zip that starts past the header rather than at byte 0.
  if (fragments.length === 0) {
    const pk = buf.indexOf("PK\u0003\u0004", 3, "latin1");
    if (pk > 0) {
      for (const entry of readZip(buf.subarray(pk))) {
        const text = decodeText(entry.buffer);
        if (!text.includes("<")) continue;
        decodedBytes += entry.buffer.length;
        collect(text, pk);
      }
    }
  }

  if (!magicOk) {
    gaps.push({
      area: "file header",
      reason: `expected the ASCII magic "${OML_MAGIC}" at offset 0`,
      remedy: "Confirm this is a module export (.oml) and not an application package (.oap/.osp).",
    });
  }
  if (fragments.length === 0) {
    // Say what the bytes look like, not just that reading failed. The payload is
    // everything past the plaintext header, and its entropy separates "this is
    // encrypted" from "this is structured and the reader missed it".
    const payload = buf.subarray(Math.min(buf.length, 512));
    const entropy = entropyBitsPerByte(payload);
    const aligned = payload.length % 16 === 0;
    const measured =
      `zlib, gzip, raw deflate at ${rawDeflateCandidates(buf).length} candidate offsets, an ` +
      `embedded zip and base64 runs were all tried; the payload measures ` +
      `${entropy.toFixed(2)} bits of entropy per byte` +
      (aligned ? ", and its length is a multiple of 16" : "");

    gaps.push({
      area: "model fragments",
      reason:
        decodedBytes > 0
          ? `${decodedBytes} byte(s) decompressed but none of it was model XML (${measured}), so the model itself is encrypted rather than only compressed`
          : entropy > 7.5
            ? `the model is encrypted: ${measured}, which is indistinguishable from random, and OutSystems does not publish the layout or a key`
            : `nothing in the container could be expanded, and the payload does not look encrypted (${measured}), so this may be a container layout this reader does not know yet`,
      remedy:
        (entropy > 7.5
          ? "No tool can read this file without the platform's key, in any language. "
          : "Run `python3 tools/oml_probe.py <file>` (or `hub probe <file>`) first: it pulls the container apart and reports every stream it can find, which is what the reader needs to learn this layout. ") +
        "For the full model, add a connection instead: Service Studio's MCP server for O11, which reads the modules you have open, or sign in to an ODC tenant and sync. A LifeTime generated-source package also works where only code-level rules are needed.",
    });
  }

  return {
    magicOk,
    byteLength: buf.length,
    digest,
    headerText,
    versionHint,
    // Deliberately not derived from the version: both platforms share that
    // model series, so the number names no platform. Only classifyOml decides.
    platformHint: undefined,
    fragments,
    strings,
    gaps,
  };
}

export interface OmlParseOptions {
  name: string;
  platform?: Platform;
  /** Asset kind, when the caller recognised one; otherwise read from the name. */
  kind?: ModuleKind;
  app?: string;
  sourcePath?: string;
}

export function parseOmlBinary(buf: Buffer, opts: OmlParseOptions): OmlModule {
  const inspection = inspectOmlBinary(buf);
  const platform = opts.platform ?? inspection.platformHint ?? "O11";

  const kind = opts.kind ?? inferKindFromName(opts.name);
  const base = emptyModule({
    key: `oml:${inspection.digest}`,
    name: opts.name,
    platform,
    kind,
    // ODC has no Architecture Canvas, so an ODC asset is an app or a library and
    // its name is not read for a layer it cannot have.
    layer: platform === "ODC" || kind.startsWith("ODC") ? odcLayerFor(kind) : inferLayerFromName(opts.name),
    app: opts.app,
    sourceKind: "oml-binary",
    sourcePath: opts.sourcePath,
  });

  base.digest = inspection.digest;
  base.sizeBytes = inspection.byteLength;
  base.extractionGaps = inspection.gaps;

  if (inspection.fragments.length > 0) {
    return buildModuleFromFragments(
      base,
      inspection.fragments.map((f) => ({ name: f.name, xml: f.text })),
    );
  }
  return base;
}

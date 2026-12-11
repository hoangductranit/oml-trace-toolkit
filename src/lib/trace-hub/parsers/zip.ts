import zlib from "node:zlib";

/**
 * A small ZIP reader, built on node:zlib so the hub carries no archive dependency.
 *
 * `.oap`, `.osp` and the LifeTime / ODC generated-source downloads are all ZIP
 * containers (`PK\x03\x04`). The central directory is read from the end of the
 * file, which is what lets a self-extracting or header-prefixed archive still
 * parse: offsets are relative to the start of the ZIP part, not the file.
 */
export interface ZipEntry {
  name: string;
  compressedSize: number;
  uncompressedSize: number;
  method: number;
  offset: number;
  isDirectory: boolean;
}

const SIG_EOCD = 0x06054b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

export function isZip(buf: Buffer): boolean {
  return buf.length > 4 && buf.readUInt32LE(0) === SIG_LOCAL;
}

function findEocd(buf: Buffer): number {
  // The end-of-central-directory record may be followed by a comment of up to 64 KiB.
  const minPos = Math.max(0, buf.length - (22 + 0xffff));
  for (let pos = buf.length - 22; pos >= minPos; pos--) {
    if (buf.readUInt32LE(pos) === SIG_EOCD) return pos;
  }
  return -1;
}

export function listZipEntries(buf: Buffer): ZipEntry[] {
  const eocd = findEocd(buf);
  if (eocd < 0) return [];

  const total = buf.readUInt16LE(eocd + 10);
  let pos = buf.readUInt32LE(eocd + 16);
  const entries: ZipEntry[] = [];

  for (let i = 0; i < total && pos + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(pos) !== SIG_CENTRAL) break;
    const method = buf.readUInt16LE(pos + 10);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const uncompressedSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");

    entries.push({
      name,
      method,
      compressedSize,
      uncompressedSize,
      offset: localOffset,
      isDirectory: name.endsWith("/"),
    });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

export function readZipEntry(buf: Buffer, entry: ZipEntry): Buffer | undefined {
  if (entry.isDirectory) return undefined;
  const pos = entry.offset;
  if (pos + 30 > buf.length || buf.readUInt32LE(pos) !== SIG_LOCAL) return undefined;

  const nameLen = buf.readUInt16LE(pos + 26);
  const extraLen = buf.readUInt16LE(pos + 28);
  const dataStart = pos + 30 + nameLen + extraLen;
  const data = buf.subarray(dataStart, dataStart + entry.compressedSize);

  try {
    if (entry.method === 0) return Buffer.from(data);
    if (entry.method === 8) return zlib.inflateRawSync(data);
  } catch {
    return undefined;
  }
  return undefined;
}

export interface ZipFileContent {
  name: string;
  buffer: Buffer;
}

export function readZip(buf: Buffer): ZipFileContent[] {
  const out: ZipFileContent[] = [];
  for (const entry of listZipEntries(buf)) {
    const data = readZipEntry(buf, entry);
    if (data) out.push({ name: entry.name, buffer: data });
  }
  return out;
}

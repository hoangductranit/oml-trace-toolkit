#!/usr/bin/env python3
"""Structural probe of an OutSystems .oml container.

Why a second reader, in another language: when the TypeScript reader finds
nothing, the useful question is no longer "parse this" but "what is this file
made of". That is reverse-engineering work, and it wants the thing Python is
good at here -- every decompressor in the standard library, byte statistics, and
a report a person can read -- without pulling a dependency into the web app.

It is read-only and offline. It never writes to the file, never calls out, and
costs no AI tokens. Run it on a module export that the hub could not read:

    python3 tools/oml_probe.py KidStart.oml
    python3 tools/oml_probe.py KidStart.oml --json
    python3 tools/oml_probe.py KidStart.oml --carve out/   # save what it finds

What it answers:

  * is the container what it claims to be (magic, header, version)
  * which of zlib / raw deflate / gzip / bzip2 / lzma / zip expands any part
  * is the payload encrypted, measured rather than assumed (entropy, and the
    16-byte alignment and block repeats that give a block cipher away)
  * where the readable text is, and what the names in it suggest
"""

from __future__ import annotations

import argparse
import bz2
import hashlib
import json
import lzma
import math
import os
import re
import sys
import zlib
import zipfile
import io
from collections import Counter
from dataclasses import dataclass, field, asdict

MAGIC = b"OML"
HEADER_SCAN = 512
MIN_STREAM = 48
# Enough offsets to be thorough on a real module without being quadratic.
MAX_CANDIDATES = 200_000
EXPAND_LIMIT = 1 << 20  # per-stream output ceiling while sweeping
ZLIB_FIRST_BYTES = {0x78, 0x58, 0x68, 0x48, 0x38, 0x28, 0x18, 0x08}


@dataclass
class Stream:
    offset: int
    method: str
    raw_bytes: int
    text_like: bool
    preview: str
    root: str | None = None


@dataclass
class Probe:
    path: str
    size: int
    sha256: str
    magic_ok: bool
    header_text: str
    version: str | None
    payload_entropy: float
    payload_aligned_16: bool
    repeated_16_blocks: int
    distinct_bytes: int
    looks_encrypted: bool
    streams: list[Stream] = field(default_factory=list)
    binary_streams: int = 0
    names: list[str] = field(default_factory=list)
    verdict: str = ""
    advice: list[str] = field(default_factory=list)


def entropy(data: bytes) -> float:
    """Shannon entropy in bits per byte. 8.0 is uniform random."""
    if not data:
        return 0.0
    counts = Counter(data)
    total = len(data)
    return -sum((n / total) * math.log2(n / total) for n in counts.values())


def printable_runs(data: bytes, minimum: int = 6) -> list[str]:
    return [m.decode("latin1") for m in re.findall(rb"[\x20-\x7e]{%d,}" % minimum, data)]


def utf16_runs(data: bytes, minimum: int = 6) -> list[str]:
    pattern = rb"(?:[\x20-\x7e]\x00){%d,}" % minimum
    return [m.decode("utf-16le", "ignore") for m in re.findall(pattern, data)]


def text_like(data: bytes) -> bool:
    sample = data[:4096]
    if not sample:
        return False
    printable = sum(1 for b in sample if 0x20 <= b <= 0x7E or b in (9, 10, 13))
    return printable / len(sample) > 0.85


def xml_root(data: bytes) -> str | None:
    """The first element name, when the stream really is text.

    Garbage carries angle brackets too, so a root found in bytes that are not
    text, or a single-letter tag, is a coincidence rather than a model.
    """
    if not text_like(data):
        return None
    head = data[:4096].decode("utf-8", "ignore")
    match = re.search(r"<([A-Za-z][\w.\-]{2,})[\s>]", head)
    return match.group(1) if match else None


def decompressors():
    """Every expansion worth trying, named so the report can say which worked."""

    # Bounded output: a wrong offset can still inflate into megabytes of noise,
    # and the first chunk is enough to tell a model from noise.
    def zlib_at(data: memoryview) -> bytes:
        return zlib.decompressobj().decompress(data, EXPAND_LIMIT)

    def raw_at(data: memoryview) -> bytes:
        return zlib.decompressobj(-zlib.MAX_WBITS).decompress(data, EXPAND_LIMIT)

    def gzip_at(data: memoryview) -> bytes:
        return zlib.decompressobj(16 + zlib.MAX_WBITS).decompress(data, EXPAND_LIMIT)

    return [("zlib", zlib_at), ("raw-deflate", raw_at), ("gzip", gzip_at)]


def candidate_offsets(data: bytes, deep: bool = False) -> list[int]:
    """Offsets a stream could start at.

    Raw deflate has no magic, so there is nothing to search for: the first byte
    is already compressed data. These are the places a container puts a stream --
    right after the header, after a stored name, after a length field -- plus a
    dense sweep of the start of the file.

    Each offset costs an inflate attempt, so the sweep is dense where a stream
    is likely and coarse where it is not. `--deep` trades that back for time: on
    a few megabytes it is minutes rather than seconds.
    """
    offsets: set[int] = set(range(3, min(len(data), (128 if deep else 32) * 1024)))

    for match in re.finditer(rb"[\x20-\x7e]{4,}", data):
        end = match.end()
        offsets.update(end + step for step in (0, 1, 2, 3, 4, 5, 8))

    fine = len(data) if deep else min(len(data), 1024 * 1024)
    offsets.update(range(0, fine - 8, 4))
    if fine < len(data):
        offsets.update(range(fine, len(data) - 8, 64))

    cap = MAX_CANDIDATES if deep else 120_000
    return sorted(o for o in offsets if 0 < o < len(data) - 8)[:cap]


def find_streams(data: bytes, limit: int = 40, deep: bool = False) -> list[Stream]:
    found: list[Stream] = []
    seen: set[tuple[int, int]] = set()
    methods = decompressors()

    view = memoryview(data)
    for offset in candidate_offsets(data, deep):
        # A view, not a slice: slicing here copies the rest of the file once per
        # candidate offset, which is what made a sweep of a few megabytes take
        # minutes instead of seconds.
        chunk = view[offset:]
        # Cheap pre-filter for the headered formats; raw deflate gets tried
        # everywhere because it cannot be recognised by its first byte.
        for name, expand in methods:
            if name == "zlib" and chunk[0] not in ZLIB_FIRST_BYTES:
                continue
            if name == "gzip" and bytes(chunk[:2]) != b"\x1f\x8b":
                continue
            # A deflate block cannot declare type 3, so those offsets are not
            # the start of a stream and need no inflate attempt.
            if name == "raw-deflate" and chunk[0] & 0x06 == 0x06:
                continue
            try:
                out = expand(chunk)
            except Exception:
                continue
            if len(out) < MIN_STREAM:
                continue
            key = (len(out), hash(out[:64]))
            if key in seen:
                continue
            seen.add(key)
            found.append(
                Stream(
                    offset=offset,
                    method=name,
                    raw_bytes=len(out),
                    text_like=text_like(out),
                    preview=out[:200].decode("utf-8", "replace").replace("\n", " "),
                    root=xml_root(out),
                )
            )
            if len(found) >= limit:
                return found
            break
    return found


def whole_file_attempts(data: bytes) -> list[Stream]:
    """bzip2 and lzma are only ever whole-file here, so they are tried once."""
    out: list[Stream] = []
    for name, fn in (("bzip2", bz2.decompress), ("lzma", lzma.decompress)):
        try:
            expanded = fn(data)
        except Exception:
            continue
        out.append(
            Stream(
                offset=0,
                method=name,
                raw_bytes=len(expanded),
                text_like=text_like(expanded),
                preview=expanded[:200].decode("utf-8", "replace"),
                root=xml_root(expanded),
            )
        )
    return out


def zip_members(data: bytes) -> list[Stream]:
    out: list[Stream] = []
    start = data.find(b"PK\x03\x04")
    if start < 0:
        return out
    try:
        archive = zipfile.ZipFile(io.BytesIO(data[start:]))
    except Exception:
        return out
    for info in archive.infolist()[:40]:
        try:
            payload = archive.read(info)
        except Exception:
            continue
        out.append(
            Stream(
                offset=start,
                method=f"zip:{info.filename}",
                raw_bytes=len(payload),
                text_like=text_like(payload),
                preview=payload[:200].decode("utf-8", "replace"),
                root=xml_root(payload),
            )
        )
    return out


def repeated_blocks(data: bytes, size: int = 16) -> int:
    """Identical cipher blocks, which CBC and CTR do not produce but ECB does."""
    blocks = Counter(data[i : i + size] for i in range(0, len(data) - size, size))
    return sum(count - 1 for count in blocks.values() if count > 1)


def probe(path: str, deep: bool = False) -> Probe:
    with open(path, "rb") as handle:
        data = handle.read()

    header = data[:HEADER_SCAN]
    header_text = " ".join(printable_runs(header, 4))[:400]
    version = None
    match = re.search(r"\b(\d{1,2}\.\d+\.\d+(?:\.\d+)?)\b", header_text)
    if match:
        version = match.group(1)

    payload = data[HEADER_SCAN:] if len(data) > HEADER_SCAN else data
    all_streams = find_streams(data, deep=deep) + whole_file_attempts(data) + zip_members(data)
    # Random bytes expand into garbage now and then, which is noise in a report:
    # keep the streams that carry text or an XML root, and count the rest.
    streams = [s for s in all_streams if s.root or s.text_like]
    binary = len(all_streams) - len(streams)

    payload_entropy = entropy(payload)
    # Inside ciphertext, short printable runs are coincidence, not names: in a
    # few megabytes of random bytes there are dozens of them. Raise the bar when
    # the payload measures random, so the report does not invent a name list.
    shortest_name = 12 if payload_entropy > 7.5 else 4
    names = sorted(
        {
            name
            for name in printable_runs(data, 5) + utf16_runs(data, 5)
            if re.fullmatch(r"[A-Za-z][\w .\-]{%d,60}" % (shortest_name - 1), name)
        }
    )[:60]
    result = Probe(
        path=path,
        size=len(data),
        sha256=hashlib.sha256(data).hexdigest()[:32],
        magic_ok=data[:3] == MAGIC,
        header_text=header_text,
        version=version,
        payload_entropy=payload_entropy,
        payload_aligned_16=len(payload) % 16 == 0,
        repeated_16_blocks=repeated_blocks(payload),
        distinct_bytes=len(set(payload)),
        looks_encrypted=payload_entropy > 7.5,
        streams=streams,
        binary_streams=binary,
        names=names,
    )

    # A stream only counts as the model when it has an XML root. Printable bytes
    # on their own prove nothing: over a few kilobytes of ciphertext, a stray
    # offset inflates into readable-looking noise often enough to matter.
    model_streams = [s for s in streams if s.root]
    text_only = [s for s in streams if not s.root and s.text_like]
    if model_streams:
        result.verdict = (
            f"readable: {len(model_streams)} stream(s) expanded, "
            f"roots {sorted({s.root for s in model_streams if s.root})}"
        )
        result.advice = [
            "The TypeScript reader can be taught this: the method and offset of each stream are above.",
            "Re-run the hub import after that, and the module will come in with its model.",
        ]
    elif result.looks_encrypted:
        result.verdict = (
            f"encrypted: {payload_entropy:.2f} bits/byte over {len(payload)} bytes is "
            "indistinguishable from random, and no stream carried a model root"
            + (f" ({len(text_only)} expanded into printable noise)" if text_only else "")
        )
        result.advice = [
            "No language helps here: without the platform's key the bytes cannot be read, in Python or anywhere else.",
            "Read the module through a connection instead: Service Studio's MCP server for O11, or sign in to the ODC tenant and sync.",
            "A LifeTime generated-source package is the other way in where only code-level rules are needed.",
        ]
    else:
        result.verdict = (
            f"structured but unread: {payload_entropy:.2f} bits/byte is below the "
            "random threshold, so this looks like a layout rather than ciphertext"
        )
        result.advice = [
            "Send this report: a payload this ordered is worth teaching the reader about.",
            "The names listed above are the strings the container stores in the clear.",
        ]
    return result


def carve(result: Probe, path: str, directory: str) -> list[str]:
    os.makedirs(directory, exist_ok=True)
    written: list[str] = []
    with open(path, "rb") as handle:
        data = handle.read()
    for index, stream in enumerate(result.streams):
        chunk = data[stream.offset :]
        try:
            if stream.method == "zlib":
                out = zlib.decompressobj().decompress(chunk)
            elif stream.method == "raw-deflate":
                out = zlib.decompressobj(-zlib.MAX_WBITS).decompress(chunk)
            elif stream.method == "gzip":
                out = zlib.decompressobj(16 + zlib.MAX_WBITS).decompress(chunk)
            else:
                continue
        except Exception:
            continue
        target = os.path.join(directory, f"{index:02d}-{stream.method}-{stream.offset}.xml")
        with open(target, "wb") as out_file:
            out_file.write(out)
        written.append(target)
    return written


def human(result: Probe) -> str:
    lines = [
        f"{result.path} — {result.size:,} bytes, sha256 {result.sha256}",
        f"OML container      {'yes' if result.magic_ok else 'no (missing the OML magic)'}",
        f"Version in header  {result.version or 'none'}",
        f"Header text        {result.header_text[:160] or '(none)'}",
        "",
        f"Payload entropy    {result.payload_entropy:.2f} bits/byte "
        f"({'random-looking' if result.looks_encrypted else 'structured'})",
        f"Distinct bytes     {result.distinct_bytes} of 256",
        f"16-byte aligned    {'yes' if result.payload_aligned_16 else 'no'}",
        f"Repeated blocks    {result.repeated_16_blocks} "
        f"({'suggests ECB' if result.repeated_16_blocks > 4 else 'none worth noting'})",
        "",
        f"Streams expanded   {len(result.streams)} readable"
        + (f", {result.binary_streams} that expanded into binary noise" if result.binary_streams else ""),
    ]
    for stream in result.streams[:20]:
        lines.append(
            f"  · {stream.method} at {stream.offset}: {stream.raw_bytes:,} bytes"
            + (f", root <{stream.root}>" if stream.root else "")
            + (" (text)" if stream.text_like and not stream.root else "")
        )
        if stream.preview.strip():
            lines.append(f"      {stream.preview[:120]}")
    if result.names:
        lines += ["", f"Names in the clear ({len(result.names)}): " + ", ".join(result.names[:20])]
    lines += ["", f"Verdict            {result.verdict}"]
    lines += [f"  → {line}" for line in result.advice]
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Probe an OutSystems .oml container.")
    parser.add_argument("file", help="the .oml to probe (read-only)")
    parser.add_argument("--json", action="store_true", help="machine-readable output")
    parser.add_argument("--carve", metavar="DIR", help="write every expanded stream into DIR")
    parser.add_argument(
        "--deep",
        action="store_true",
        help="try every 4-byte offset in the whole file (slow on large files)",
    )
    args = parser.parse_args()

    if not os.path.exists(args.file):
        print(f"{args.file}: not found", file=sys.stderr)
        return 2

    result = probe(args.file, deep=args.deep)
    if args.carve:
        written = carve(result, args.file, args.carve)
        print(f"Wrote {len(written)} stream(s) into {args.carve}", file=sys.stderr)

    if args.json:
        print(json.dumps(asdict(result), indent=2))
    else:
        print(human(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

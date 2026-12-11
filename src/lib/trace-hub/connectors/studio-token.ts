import fs from "node:fs";
import path from "node:path";
import { hubDir } from "../db/connection";

/**
 * Service Studio's session tokens, kept between runs.
 *
 * Studio mints a token only after the developer approves the hub in a dialog it
 * puts on screen. A token that lives in memory dies with the process, so a CLI
 * sync would put that dialog up again on every command — which trains a person
 * to click Allow without reading it. It is an authorization token, so it is
 * written owner-only, beside the cache and outside the repository, and never
 * into a connection profile.
 */

const TOKEN_FILE = "studio-tokens.json";

type Store = Record<string, string>;

function storePath(): string {
  return path.join(hubDir(), TOKEN_FILE);
}

function read(): Store {
  const file = storePath();
  if (!fs.existsSync(file)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Store) : {};
  } catch {
    return {};
  }
}

function write(store: Store): void {
  const dir = hubDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = storePath();
  fs.writeFileSync(file, `${JSON.stringify(store, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
    fs.chmodSync(dir, 0o700);
  } catch {
    /* a filesystem without POSIX modes */
  }
}

export function studioTokenLocation(): string {
  return storePath();
}

export function readStudioToken(profileId: string): string | undefined {
  return read()[profileId];
}

export function writeStudioToken(profileId: string, token: string): void {
  const store = read();
  store[profileId] = token;
  write(store);
}

/**
 * Forgets a token. Studio invalidates one when it restarts or the developer
 * revokes the hub, and a dead token is worth one fresh approval, not a loop of
 * rejected calls.
 */
export function clearStudioToken(profileId: string): void {
  const store = read();
  if (!(profileId in store)) return;
  delete store[profileId];
  write(store);
}

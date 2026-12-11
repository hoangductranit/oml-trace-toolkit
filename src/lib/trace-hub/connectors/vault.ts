import fs from "node:fs";
import path from "node:path";
import { hubDir } from "../db/connection";

/**
 * Local credential store.
 *
 * None of the OutSystems source-code APIs has an interactive browser sign-in:
 * ODC's Asset Repository takes an API Client's client id and secret, LifeTime
 * takes a service-account token, and Service Center takes a user and password.
 * They are typed once, so the hub keeps them here instead of asking for them on
 * every sync.
 *
 * The file sits next to the cache in `.oml-hub/`, never in the repository, and
 * is written owner-only (0600) in an owner-only directory, the way a CLI keeps
 * its own credentials. An environment variable of the same name always wins, so
 * a shared machine can keep its secrets out of any file.
 */
const VAULT_FILE = "credentials.json";

type Vault = Record<string, Record<string, string>>;

function vaultPath(): string {
  return path.join(hubDir(), VAULT_FILE);
}

function readVault(): Vault {
  const file = vaultPath();
  if (!fs.existsSync(file)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Vault) : {};
  } catch {
    return {};
  }
}

function writeVault(vault: Vault): void {
  const dir = hubDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = vaultPath();
  fs.writeFileSync(file, `${JSON.stringify(vault, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
    fs.chmodSync(dir, 0o700);
  } catch {
    /* a filesystem without POSIX modes, such as a Windows share */
  }
}

/** Where the stored credentials live, so the UI can say it out loud. */
export function vaultLocation(): string {
  return vaultPath();
}

export function readStoredSecret(profileId: string, env: string): string | undefined {
  const value = readVault()[profileId]?.[env];
  return value && value.trim().length > 0 ? value : undefined;
}

/** The names, never the values, of what this profile has stored. */
export function storedSecretNames(profileId: string): string[] {
  return Object.entries(readVault()[profileId] ?? {})
    .filter(([, value]) => value.trim().length > 0)
    .map(([env]) => env);
}

/** Saves the non-empty entries and removes any the caller cleared. */
export function saveSecrets(profileId: string, secrets: Record<string, string>): string[] {
  const vault = readVault();
  const current = { ...(vault[profileId] ?? {}) };
  for (const [env, value] of Object.entries(secrets)) {
    if (typeof value !== "string" || value.trim().length === 0) delete current[env];
    else current[env] = value.trim();
  }
  if (Object.keys(current).length === 0) delete vault[profileId];
  else vault[profileId] = current;
  writeVault(vault);
  return storedSecretNames(profileId);
}

export function forgetSecrets(profileId: string): void {
  const vault = readVault();
  if (!(profileId in vault)) return;
  delete vault[profileId];
  writeVault(vault);
}

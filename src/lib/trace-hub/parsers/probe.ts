import "server-only";

/**
 * The container probe, for code that a React page could reach.
 *
 * The implementation has no `server-only` guard because the CLI and the
 * connectors run it too; this file is the guarded door, so an accidental client
 * import fails at build time instead of shipping a subprocess call to a browser.
 */
export { probeContainer, PROBE_SIZE_LIMIT, type ProbeResult } from "./probe-core";

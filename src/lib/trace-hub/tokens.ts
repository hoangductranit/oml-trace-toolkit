import type { OmlModule } from "./types";

/**
 * What the same inspection would have cost through raw MCP calls.
 *
 * An agent reading a module over MCP pays for the payload of every element it
 * opens: a screen with its widget tree, an action with its whole flow, plus the
 * surrounding JSON envelope. Measured against a mid-size Reactive module, one
 * screen read lands in the 10k-14k token range, which is where these per-element
 * weights come from. They are a documented estimate, not a measurement of your
 * tenant, and the hub itself spends none of them: the sync path is plain HTTP and
 * JSON-RPC, so `aiTokensUsed` is always 0.
 */
const TOKENS_PER_SCREEN = 2_400;
const TOKENS_PER_ACTION = 900;
const TOKENS_PER_ENTITY = 420;
const TOKENS_PER_STRUCTURE = 160;
const TOKENS_PER_REST = 240;
const TOKENS_PER_NODE = 110;
/** Roughly four characters per token for code and query text. */
const CHARS_PER_TOKEN = 4;
/** Each MCP round trip repeats a tool envelope and instructions. */
const TOKENS_PER_CALL_OVERHEAD = 450;

export function estimateRawMcpTokens(modules: OmlModule[]): number {
  let total = 0;
  for (const mod of modules) {
    let calls = 1;
    total += TOKENS_PER_CALL_OVERHEAD;
    total += mod.screens.length * TOKENS_PER_SCREEN;
    total += mod.actions.length * TOKENS_PER_ACTION;
    total += mod.entities.length * TOKENS_PER_ENTITY;
    total += mod.structures.length * TOKENS_PER_STRUCTURE;
    total += mod.restEndpoints.length * TOKENS_PER_REST;
    calls += mod.screens.length + mod.actions.length + 2;

    for (const action of mod.actions) {
      total += action.nodes.length * TOKENS_PER_NODE;
      for (const node of action.nodes) {
        const inline = (node.sql?.query ?? "") + (node.script?.code ?? "");
        total += Math.ceil(inline.length / CHARS_PER_TOKEN);
      }
    }
    for (const frag of mod.codeFragments) {
      total += Math.ceil((frag.code?.length ?? 0) / CHARS_PER_TOKEN);
    }
    total += calls * TOKENS_PER_CALL_OVERHEAD;
  }
  return total;
}

export interface TokenSavings {
  aiTokensUsed: 0;
  rawMcpEstimate: number;
  savedTokens: number;
  /** Share of a 200k context window the raw path would have consumed. */
  contextWindowShare: number;
}

export function tokenSavings(rawMcpEstimate: number, contextWindow = 200_000): TokenSavings {
  return {
    aiTokensUsed: 0,
    rawMcpEstimate,
    savedTokens: rawMcpEstimate,
    contextWindowShare: Math.min(1, rawMcpEstimate / contextWindow),
  };
}

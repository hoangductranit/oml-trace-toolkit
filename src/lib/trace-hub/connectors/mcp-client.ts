import type { FetchLike } from "./oauth";

/**
 * A small MCP client over the HTTP transport.
 *
 * Enough of the protocol to read: initialize, the catalog, and tool calls. The
 * hub never calls a tool that edits or publishes anything, so no model runs and
 * no AI tokens are spent — these are plain reads of the tenant's own index.
 *
 * The transport answers either `application/json` or an SSE stream, and the
 * server picks, so both are parsed here.
 */

const PROTOCOL_VERSION = "2025-06-18";

export interface McpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export class McpError extends Error {
  constructor(
    message: string,
    readonly hint?: string,
  ) {
    super(message);
    this.name = "McpError";
  }
}

interface JsonRpcResponse {
  id?: number | string;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

/** Pulls the JSON-RPC payloads out of a body, whichever framing was used. */
export function parseRpcBody(contentType: string, body: string): JsonRpcResponse[] {
  if (contentType.includes("text/event-stream")) {
    const payloads: JsonRpcResponse[] = [];
    for (const line of body.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try {
        payloads.push(JSON.parse(data) as JsonRpcResponse);
      } catch {
        /* a comment or a keep-alive frame */
      }
    }
    return payloads;
  }
  if (!body.trim()) return [];
  const parsed = JSON.parse(body) as JsonRpcResponse | JsonRpcResponse[];
  return Array.isArray(parsed) ? parsed : [parsed];
}

export interface McpSessionOptions {
  endpoint: string;
  token: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  onProgress?: (message: string) => void;
}

export class McpSession {
  private sessionId?: string;
  private nextId = 1;
  private readonly fetchImpl: FetchLike;
  private initialized = false;

  constructor(private readonly options: McpSessionOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private headers(): Record<string, string> {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${this.options.token}`,
      "mcp-protocol-version": PROTOCOL_VERSION,
    };
    if (this.sessionId) headers["mcp-session-id"] = this.sessionId;
    return headers;
  }

  private async send(method: string, params?: unknown, notification = false): Promise<unknown> {
    const id = notification ? undefined : this.nextId++;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.timeoutMs ?? 60_000);
    let response: Response;
    try {
      response = await this.fetchImpl(this.options.endpoint, {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({ jsonrpc: "2.0", ...(id ? { id } : {}), method, ...(params ? { params } : {}) }),
        signal: controller.signal,
      });
    } catch (error) {
      throw new McpError(`${method} could not reach ${this.options.endpoint}.`, (error as Error).message);
    } finally {
      clearTimeout(timer);
    }

    const sessionId = response.headers.get("mcp-session-id");
    if (sessionId) this.sessionId = sessionId;

    if (response.status === 401 || response.status === 403) {
      throw new McpError(
        `The tenant refused the token on ${method}.`,
        "Sign in again: the sign-in may have been revoked or the token may belong to another tenant.",
      );
    }

    const text = await response.text();
    if (!response.ok) {
      throw new McpError(`${method} answered ${response.status} ${response.statusText}.`, text.slice(0, 400));
    }
    if (notification) return undefined;

    const payloads = parseRpcBody(response.headers.get("content-type") ?? "", text);
    const answer = payloads.find((p) => p.id === id) ?? payloads.find((p) => p.result || p.error);
    if (!answer) throw new McpError(`${method} answered with nothing the hub could read.`, text.slice(0, 300));
    if (answer.error) {
      throw new McpError(`${method} was refused: ${answer.error.message}`, JSON.stringify(answer.error.data ?? {}).slice(0, 300));
    }
    return answer.result;
  }

  async initialize(): Promise<{ serverName?: string; serverVersion?: string }> {
    if (this.initialized) return {};
    const result = (await this.send("initialize", {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "oml-trace-hub", version: "0.1.0" },
    })) as { serverInfo?: { name?: string; version?: string } };
    await this.send("notifications/initialized", undefined, true).catch(() => undefined);
    this.initialized = true;
    return { serverName: result?.serverInfo?.name, serverVersion: result?.serverInfo?.version };
  }

  /**
   * The live catalog. Tool names change server-side, so the hub reads them
   * rather than hardcoding any, and pages until the cursor runs out.
   */
  async listTools(): Promise<McpTool[]> {
    await this.initialize();
    const tools: McpTool[] = [];
    let cursor: string | undefined;
    do {
      const result = (await this.send("tools/list", cursor ? { cursor } : {})) as {
        tools?: McpTool[];
        nextCursor?: string;
      };
      for (const tool of result?.tools ?? []) if (tool?.name) tools.push(tool);
      cursor = result?.nextCursor;
    } while (cursor && tools.length < 500);
    return tools;
  }

  async callTool(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
    await this.initialize();
    this.options.onProgress?.(`Reading ${name}`);
    const result = (await this.send("tools/call", { name, arguments: args })) as {
      content?: { type: string; text?: string }[];
      structuredContent?: unknown;
      isError?: boolean;
    };
    if (result?.isError) {
      const text = result.content?.map((c) => c.text).filter(Boolean).join("\n") ?? "";
      throw new McpError(`${name} reported an error.`, text.slice(0, 400));
    }
    if (result?.structuredContent !== undefined) return result.structuredContent;

    const texts = (result?.content ?? [])
      .filter((part) => part.type === "text" && typeof part.text === "string")
      .map((part) => part.text as string);
    if (texts.length === 0) return undefined;
    const joined = texts.join("\n");
    try {
      return JSON.parse(joined);
    } catch {
      return joined;
    }
  }
}

/**
 * Picks a tool out of the live catalog by what it is for.
 *
 * The catalog is the server's to name, so matching is on substrings of the name
 * and the description, best match first, and a miss is reported rather than
 * guessed at.
 */
export function pickTool(tools: McpTool[], wants: { name?: RegExp; describes?: RegExp }): McpTool | undefined {
  if (wants.name) {
    const byName = tools.find((tool) => wants.name!.test(tool.name));
    if (byName) return byName;
  }
  if (wants.describes) {
    return tools.find((tool) => wants.describes!.test(`${tool.name} ${tool.description ?? ""}`));
  }
  return undefined;
}

/** Rows out of a tool result, whatever envelope the tool wrapped them in. */
export function rowsOf(result: unknown, keys: string[]): Record<string, unknown>[] {
  if (Array.isArray(result)) return result.filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null);
  if (!result || typeof result !== "object") return [];
  const record = result as Record<string, unknown>;
  for (const key of keys) {
    const value = record[key];
    if (Array.isArray(value)) {
      return value.filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null);
    }
  }
  // Some tools answer with a single object; one row is still a row.
  return Object.keys(record).length > 0 ? [record] : [];
}

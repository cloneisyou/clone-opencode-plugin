const PROTOCOL = "2026-07-28"
const REQUEST_MS = 40_000

export type ToolResult =
  | { readonly status: "ok"; readonly value: Record<string, unknown> }
  | { readonly status: "unauthorized" }
  | { readonly status: "refused"; readonly code: string }
  | { readonly status: "unavailable" }

export type ToolCall = {
  readonly server: URL
  readonly access: string
  readonly name: string
  readonly arguments: Record<string, unknown>
}

export async function callTool(call: ToolCall): Promise<ToolResult> {
  const response = await send(call)
  if (!response) return { status: "unavailable" }
  if (response.status === 401) return { status: "unauthorized" }
  if (!response.ok) return { status: "unavailable" }
  const body: unknown = await response.json().catch(() => undefined)
  return readResult(record(record(body).result))
}

function send(call: ToolCall): Promise<Response | undefined> {
  return fetch(call.server, {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${call.access}`,
      "content-type": "application/json",
      "mcp-method": "tools/call",
      "mcp-name": call.name,
      "mcp-protocol-version": PROTOCOL,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: call.name,
        arguments: call.arguments,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": PROTOCOL,
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_MS),
  }).catch(() => undefined)
}

function readResult(result: Record<string, unknown>): ToolResult {
  if (result.isError === true) return { status: "refused", code: errorCode(result.content) }
  if (typeof result.structuredContent !== "object" || result.structuredContent === null) return { status: "unavailable" }
  return { status: "ok", value: record(result.structuredContent) }
}

function errorCode(content: unknown): string {
  const message = Array.isArray(content) ? record(content[0]).text : undefined
  return typeof message === "string" ? (message.split(":", 1)[0] ?? "") : ""
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {}
}

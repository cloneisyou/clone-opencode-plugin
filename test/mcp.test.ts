import assert from "node:assert/strict"
import { type TestContext, test } from "node:test"
import { callTool } from "../src/clone/mcp.ts"
import { type Reply, serve } from "./server.ts"

const result = (value: object): Reply => ({ json: { jsonrpc: "2.0", id: 1, result: value } })

async function call(t: TestContext, reply: Reply) {
  const clone = await serve(t, () => reply)
  const outcome = await callTool({
    server: new URL(`${clone.origin}/mcp`),
    access: "access-1",
    name: "predict_followup_prompts",
    arguments: { count: 1 },
  })
  return { outcome, request: clone.received[0] }
}

test("calls a Clone tool with the person's sign-in", async (t) => {
  const { outcome, request } = await call(t, result({ structuredContent: { predictions: [] } }))
  assert.deepEqual(outcome, { status: "ok", value: { predictions: [] } })
  assert.equal(request?.headers.authorization, "Bearer access-1")
  assert.equal(request?.headers["mcp-name"], "predict_followup_prompts")
  const { method, params } = JSON.parse(request?.body ?? "")
  assert.deepEqual([method, params.name, params.arguments], ["tools/call", "predict_followup_prompts", { count: 1 }])
})

test("keeps a refusal, a lost sign-in and an outage apart", async (t) => {
  const refusal = { isError: true, content: [{ type: "text", text: "quota_exceeded: This week's Clones are used up." }] }
  const outcomes: [Reply, object][] = [
    [result(refusal), { status: "refused", code: "quota_exceeded" }],
    [result({ isError: true }), { status: "refused", code: "" }],
    [{ status: 401 }, { status: "unauthorized" }],
    [{ status: 429 }, { status: "unavailable" }],
    [{ status: 503 }, { status: "unavailable" }],
    [{ body: "<html>" }, { status: "unavailable" }],
    [{ json: [] }, { status: "unavailable" }],
    [result({ content: [] }), { status: "unavailable" }],
  ]
  for (const [reply, expected] of outcomes) assert.deepEqual((await call(t, reply)).outcome, expected)
})

test("an unreachable Clone is an outage", async () => {
  const outcome = await callTool({ server: new URL("http://127.0.0.1:1/mcp"), access: "access-1", name: "any", arguments: {} })
  assert.deepEqual(outcome, { status: "unavailable" })
})

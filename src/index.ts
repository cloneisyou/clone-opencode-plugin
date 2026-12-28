import { Plugin } from "@opencode/plugin"
import { type Account, registerAccount } from "./account.ts"
import type { ToolResult } from "./clone/mcp.ts"
import { secureURL } from "./clone/oauth.ts"
import { CloneRpc, type SuggestInput, type SuggestOutput } from "./rpc.ts"
import { conversation, type Reaction, reaction } from "./transcript.ts"

const CLONE_MCP = "https://mcp.clone.is/mcp"

export default Plugin.define({
  id: "clone",
  async setup(ctx) {
    const account = await registerAccount(ctx, secureURL(ctx.options.server ?? CLONE_MCP))
    await ctx.rpc.register(CloneRpc, {
      suggest: (input) => suggest(ctx, account, input as SuggestInput),
      connect: async () => ({ url: await account.connect() }),
    })
  },
})

async function suggest(ctx: Plugin.Context, account: Account, input: SuggestInput): Promise<SuggestOutput> {
  const history = await ctx.session.context({ sessionID: input.sessionID })
  if (input.previous) {
    const reacted = reaction(history, input.previous, input.previous.inserted)
    if (reacted) await report(account, input.previous.id, reacted)
  }
  const context = conversation(history)
  if (!context) return { status: "none" }
  const result = await account.call("predict_followup_prompts", { messages: context.messages, count: 1 })
  if (result.status === "unauthorized") return { status: "signed_out" }
  if (result.status === "refused" && result.code === "quota_exceeded") return { status: "quota_exceeded" }
  if (result.status !== "ok") {
    console.warn(`Clone gave no suggestion: ${reason(result)}`)
    return { status: "unavailable" }
  }
  const [prediction] = result.value.predictions as ReadonlyArray<{ prediction_id: string; text: string }>
  if (!prediction) return { status: "none" }
  return {
    status: "suggested",
    suggestion: { id: prediction.prediction_id, turn: context.turn, text: prediction.text },
  }
}

async function report(account: Account, predictionID: string, reacted: Reaction): Promise<void> {
  const result = await account.call("feedback_loop", { prediction_id: predictionID, ...reacted })
  if (result.status !== "ok") console.warn(`Clone did not take a reaction: ${reason(result)}`)
}

function reason(result: Exclude<ToolResult, { status: "ok" }>): string {
  return result.status === "refused" ? result.code : result.status
}

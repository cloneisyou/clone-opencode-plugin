import type { Plugin } from "@opencode/plugin"
import { withoutSecrets } from "./secrets.ts"

const MAX_MESSAGES = 20
const MAX_CHARACTERS = 4_000
const GAP = "\n[…]\n"

export type SessionMessage = Awaited<ReturnType<Plugin.Context["session"]["context"]>>[number]

export type Turn = {
  readonly role: "user" | "assistant"
  readonly content: string
}

export type Conversation = {
  readonly turn: string
  readonly messages: readonly Turn[]
}

export type Reaction =
  | { readonly result: "accept" }
  | { readonly result: "edit" | "reject"; readonly answer: string }

/** What Clone reads to predict the next prompt, or nothing when the last turn did not end with an answer. */
export function conversation(history: readonly SessionMessage[]): Conversation | undefined {
  const last = history.at(-1)
  if (last?.type !== "idle" || last.outcome !== "succeeded") return undefined
  const turns = history.reduce<Turn[]>(appendTurn, [])
  if (turns.at(-1)?.role !== "assistant") return undefined
  return { turn: last.id, messages: turns.slice(-MAX_MESSAGES) }
}

/** What the person sent after `turn`, compared with what Clone had suggested. */
export function reaction(
  history: readonly SessionMessage[],
  suggestion: { readonly turn: string; readonly text: string },
  inserted: boolean,
): Reaction | undefined {
  const start = history.findIndex((message) => message.id === suggestion.turn)
  if (start < 0) return undefined
  const sent = history.slice(start + 1).find((message) => message.type === "user")?.text.trim()
  if (!sent) return undefined
  if (sent === suggestion.text.trim()) return { result: "accept" }
  return { result: inserted ? "edit" : "reject", answer: shareable(sent) }
}

function appendTurn(turns: Turn[], message: SessionMessage): Turn[] {
  const turn = readTurn(message)
  if (!turn) return turns
  if (turn.role === "assistant" && turns.at(-1)?.role === "assistant") turns.pop()
  turns.push(turn)
  return turns
}

function readTurn(message: SessionMessage): Turn | undefined {
  const text = spokenText(message).trim()
  if (!text) return undefined
  return { role: message.type === "user" ? "user" : "assistant", content: shareable(text) }
}

function spokenText(message: SessionMessage): string {
  if (message.type === "user") return message.text
  if (message.type !== "assistant") return ""
  return message.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n\n")
}

function shareable(text: string): string {
  return shorten(withoutSecrets(text))
}

function shorten(text: string): string {
  if (text.length <= MAX_CHARACTERS) return text
  const half = Math.floor((MAX_CHARACTERS - GAP.length) / 2)
  return `${text.slice(0, half)}${GAP}${text.slice(-half)}`.toWellFormed()
}

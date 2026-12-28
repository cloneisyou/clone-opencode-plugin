import { Rpc } from "@opencode/plugin/rpc"

const TEXT = { type: "string" } as const

const SUGGESTION = {
  type: "object",
  properties: { id: TEXT, turn: TEXT, text: TEXT },
  required: ["id", "turn", "text"],
  additionalProperties: false,
} as const

const PREVIOUS = {
  type: "object",
  properties: { ...SUGGESTION.properties, inserted: { type: "boolean" } },
  required: [...SUGGESTION.required, "inserted"],
  additionalProperties: false,
} as const

export type Suggestion = {
  readonly id: string
  readonly turn: string
  readonly text: string
}

export type SuggestInput = {
  readonly sessionID: string
  readonly previous?: Suggestion & { readonly inserted: boolean }
}

export type SuggestOutput =
  | { readonly status: "suggested"; readonly suggestion: Suggestion }
  | { readonly status: "none" | "signed_out" | "quota_exceeded" | "unavailable" }

export const CloneRpc = Rpc.define({
  id: "clone",
  methods: {
    suggest: {
      input: {
        type: "object",
        properties: { sessionID: TEXT, previous: PREVIOUS },
        required: ["sessionID"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          status: { enum: ["suggested", "none", "signed_out", "quota_exceeded", "unavailable"] },
          suggestion: SUGGESTION,
        },
        required: ["status"],
        additionalProperties: false,
      },
    },
    connect: {
      input: { type: "object", additionalProperties: false },
      output: { type: "object", properties: { url: TEXT }, required: ["url"], additionalProperties: false },
    },
  },
  events: {},
})

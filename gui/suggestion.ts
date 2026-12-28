export type Suggestion = {
  readonly id: string
  readonly turn: string
  readonly text: string
}

export type Previous = Suggestion & { readonly inserted: boolean }

export type Answer =
  | { readonly status: "suggested"; readonly suggestion: Suggestion }
  | { readonly status: "none" | "signed_out" | "quota_exceeded" | "unavailable" }

/** Where one session stands between two prompts. `previous` is a suggestion the person saw and Clone has not heard back about. */
export type State =
  | { readonly at: "resting" | "finished"; readonly previous?: Previous }
  | { readonly at: "asking" }
  | { readonly at: "signed_out" }
  | { readonly at: "offered"; readonly suggestion: Suggestion; readonly seen: boolean; readonly inserted: boolean }

export const RESTING: State = { at: "resting" }

export function resting(state: State): State {
  return carry("resting", state)
}

export function finished(state: State): State {
  return carry("finished", state)
}

export function answered(answer: Answer): State {
  if (answer.status === "suggested")
    return { at: "offered", suggestion: answer.suggestion, seen: false, inserted: false }
  return answer.status === "signed_out" ? { at: "signed_out" } : RESTING
}

export function shown(state: State): State {
  return state.at === "offered" ? { ...state, seen: true, inserted: false } : state
}

export function inserted(state: State): State {
  return state.at === "offered" ? { ...state, inserted: true } : state
}

export function signedIn(state: State): State {
  return state.at === "signed_out" ? { at: "finished" } : state
}

function carry(at: "resting" | "finished", state: State): State {
  const previous = unreported(state)
  return previous ? { at, previous } : { at }
}

function unreported(state: State): Previous | undefined {
  if (state.at === "offered") return state.seen ? { ...state.suggestion, inserted: state.inserted } : undefined
  return "previous" in state ? state.previous : undefined
}

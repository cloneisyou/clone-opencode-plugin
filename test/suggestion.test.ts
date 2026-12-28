import assert from "node:assert/strict"
import { test } from "node:test"
import { answered, finished, inserted, RESTING, resting, shown, signedIn, type State } from "../gui/suggestion.ts"

const suggestion = { id: "prediction-1", turn: "turn-1", text: "Run the tests" }
const offer = () => answered({ status: "suggested", suggestion })
const nextTurn = (state: State) => finished(resting(state))

test("a suggestion the person never saw is not reported", () => {
  assert.deepEqual(nextTurn(offer()), { at: "finished" })
})

test("a suggestion the person saw is reported with the next request", () => {
  assert.deepEqual(nextTurn(shown(offer())), { at: "finished", previous: { ...suggestion, inserted: false } })
  assert.deepEqual(nextTurn(inserted(shown(offer()))), { at: "finished", previous: { ...suggestion, inserted: true } })
})

test("clearing an inserted suggestion makes it an ordinary offer again", () => {
  assert.deepEqual(nextTurn(shown(inserted(shown(offer())))), {
    at: "finished",
    previous: { ...suggestion, inserted: false },
  })
})

test("a turn that failed keeps the report for the next one", () => {
  assert.deepEqual(finished(resting(resting(shown(offer())))), {
    at: "finished",
    previous: { ...suggestion, inserted: false },
  })
})

test("signing in asks again only where Clone had asked for a sign-in", () => {
  assert.deepEqual(signedIn(answered({ status: "signed_out" })), { at: "finished" })
  assert.equal(signedIn(RESTING), RESTING)
})

test("no suggestion leaves the prompt box alone", () => {
  for (const status of ["none", "quota_exceeded", "unavailable"] as const) assert.equal(answered({ status }), RESTING)
})

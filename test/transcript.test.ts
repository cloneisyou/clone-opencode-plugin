import assert from "node:assert/strict"
import { test } from "node:test"
import { conversation, reaction, type SessionMessage } from "../src/transcript.ts"

const message = (value: Record<string, unknown>) => value as unknown as SessionMessage
const user = (id: string, text: string) => message({ id, type: "user", text })
const assistant = (id: string, ...content: object[]) => message({ id, type: "assistant", content })
const text = (value: string) => ({ type: "text", text: value })
const idle = (id: string, outcome = "succeeded") => message({ id, type: "idle", outcome })

test("sends what was said, without tools, reasoning or files", () => {
  const history = [
    message({ id: "u1", type: "user", text: "Fix the date test", files: [{ uri: "file:///private/notes.txt" }] }),
    assistant("a1", { type: "reasoning", text: "thinking" }, text("Looking."), { type: "tool", state: { output: "secret file" } }),
    assistant("a2", text("Fixed it.")),
    idle("turn-1"),
  ]
  assert.deepEqual(conversation(history), {
    turn: "turn-1",
    messages: [
      { role: "user", content: "Fix the date test" },
      { role: "assistant", content: "Fixed it." },
    ],
  })
})

test("sends nothing unless the last turn succeeded with an answer", () => {
  const said = [user("u1", "Fix it"), assistant("a1", text("Fixed."))]
  assert.equal(conversation(said), undefined)
  assert.equal(conversation([...said, idle("turn-1", "failed")]), undefined)
  assert.equal(conversation([...said, idle("turn-1", "interrupted")]), undefined)
  assert.equal(conversation([user("u1", "Fix it"), assistant("a1", { type: "tool" }), idle("turn-1")]), undefined)
  assert.equal(conversation([]), undefined)
})

test("keeps the latest 20 messages and the ends of a long one", () => {
  const long = `start ${"x".repeat(9_000)} end`
  const history = Array.from({ length: 15 }, (_, i) => [user(`u${i}`, `ask ${i}`), assistant(`a${i}`, text(long))]).flat()
  const sent = conversation([...history, idle("turn-1")])
  assert.equal(sent?.messages.length, 20)
  assert.equal(sent?.messages[0]?.content, "ask 5")
  const answer = sent?.messages.at(-1)?.content ?? ""
  assert.ok(answer.length <= 4_000)
  assert.match(answer, /^start x+\n\[…\]\nx+ end$/)
})

test("cutting a long message never splits a character", () => {
  const sent = conversation([user("u1", "🙂".repeat(5_000)), assistant("a1", text("ok")), idle("turn-1")])
  assert.ok(sent?.messages[0]?.content.isWellFormed())
})

test("hides credentials before anything leaves", () => {
  const key = `sk-${"a1".repeat(20)}`
  const history = [user("u1", `use ${key}`), assistant("a1", text(`saved ${key}`)), idle("turn-1"), user("u2", `now ${key}`)]
  const sent = JSON.stringify([
    conversation(history.slice(0, 3)),
    reaction(history, { turn: "turn-1", text: "Run the tests" }, false),
  ])
  assert.ok(!sent.includes(key))
  assert.equal(sent.match(/\[hidden\]/g)?.length, 3)
})

test("tells Clone what the person did with a suggestion", () => {
  const suggestion = { turn: "turn-1", text: "Run the tests" }
  const after = (...sent: string[]) => [
    user("u1", "Fix it"),
    assistant("a1", text("Fixed.")),
    idle("turn-1"),
    ...sent.map((value, i) => user(`next-${i}`, value)),
  ]
  assert.deepEqual(reaction(after("Run the tests "), suggestion, true), { result: "accept" })
  assert.deepEqual(reaction(after("Run the tests"), suggestion, false), { result: "accept" })
  assert.deepEqual(reaction(after("Run the unit tests"), suggestion, true), { result: "edit", answer: "Run the unit tests" })
  assert.deepEqual(reaction(after("Write docs", "Run the tests"), suggestion, false), { result: "reject", answer: "Write docs" })
  assert.equal(reaction(after(), suggestion, false), undefined)
  assert.equal(reaction(after("Write docs"), { ...suggestion, turn: "undone" }, false), undefined)
})

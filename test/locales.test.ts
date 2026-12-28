import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

const read = (language: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`../gui/locales/${language}.json`, import.meta.url), "utf8"))

test("every sentence exists in English and Korean", () => {
  const [english, korean] = [read("en"), read("ko")]
  assert.deepEqual(Object.keys(korean), Object.keys(english))
  for (const sentence of [...Object.values(english), ...Object.values(korean)]) assert.ok(sentence.trim())
})

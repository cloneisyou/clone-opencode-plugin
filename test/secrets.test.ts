import assert from "node:assert/strict"
import { test } from "node:test"
import { withoutSecrets } from "../src/secrets.ts"

const letters = "aB3".repeat(20)

test("hides common credentials", () => {
  const secrets = [
    `sk-proj-${letters}`,
    `sk_live_${letters}`,
    `ghp_${letters.slice(0, 36)}`,
    `github_pat_${letters}`,
    `glpat-${letters.slice(0, 20)}`,
    `xoxb-${letters}`,
    "AKIAIOSFODNN7EXAMPLE",
    `AIza${letters.slice(0, 35)}`,
    `eyJ${letters}.${letters}.${letters}`,
    `-----BEGIN RSA PRIVATE KEY-----\n${letters}\n-----END RSA PRIVATE KEY-----`,
    `-----BEGIN PRIVATE KEY-----\n${letters}`,
  ]
  for (const secret of secrets) assert.equal(withoutSecrets(`before ${secret}`), "before [hidden]")
  assert.equal(withoutSecrets(`Authorization: Bearer ${letters}`), "Authorization: Bearer [hidden]")
  assert.equal(withoutSecrets('DB_PASSWORD="hunter2hunter2"'), 'DB_PASSWORD="[hidden]"')
  assert.equal(withoutSecrets(`{"api_key": "${letters}"}`), '{"api_key": "[hidden]"}')
})

test("leaves ordinary prompts as they are", () => {
  const prompts = [
    "Fix the failing date test and run it again",
    "비밀번호 재설정 화면을 고쳐 줘",
    "Why does the token count differ? See src/token.ts:42",
    "rename task-list to skill-list in apps/desktop",
    "password: string",
  ]
  for (const prompt of prompts) assert.equal(withoutSecrets(prompt), prompt)
})

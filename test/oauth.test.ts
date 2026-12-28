import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { type TestContext, test } from "node:test"
import { GrantRejected, refreshTokens, revokeTokens, secureURL, signIn } from "../src/clone/oauth.ts"
import { type Reply, serve } from "./server.ts"

const TOKENS = { access_token: "access-1", refresh_token: "refresh-1", expires_in: 3600 }

async function startClone(t: TestContext, replies: Record<string, (origin: string) => Reply> = {}) {
  const defaults: Record<string, (origin: string) => Reply> = {
    "/.well-known/oauth-protected-resource/mcp": (origin) => ({
      json: { resource: `${origin}/mcp`, authorization_servers: [origin] },
    }),
    "/.well-known/oauth-authorization-server": (origin) => ({
      json: {
        issuer: origin,
        authorization_endpoint: `${origin}/authorize`,
        token_endpoint: `${origin}/token`,
        registration_endpoint: `${origin}/register`,
        revocation_endpoint: `${origin}/revoke`,
      },
    }),
    "/register": () => ({ json: { client_id: "client-1" } }),
    "/token": () => ({ json: TOKENS }),
  }
  const clone = await serve(t, ({ path }, origin) => ({ ...defaults, ...replies })[path]?.(origin) ?? {})
  const sent = (path: string) => clone.received.filter((request) => request.path === path).map((request) => request.body)
  return { ...clone, resource: new URL(`${clone.origin}/mcp`), sent }
}

const redirect = (page: string, answer: Record<string, string>) => {
  const asked = new URL(page).searchParams
  const url = new URL(asked.get("redirect_uri") ?? "")
  for (const [name, value] of Object.entries({ state: asked.get("state") ?? "", ...answer })) url.searchParams.set(name, value)
  return fetch(url)
}

test("signs in and proves it is the app that started", async (t) => {
  const clone = await startClone(t)
  const started = await signIn(clone.resource, "OpenCode")
  const asked = new URL(started.url).searchParams
  assert.equal(asked.get("resource"), clone.resource.href)
  assert.match(asked.get("redirect_uri") ?? "", /^http:\/\/127\.0\.0\.1:\d+\/callback$/)
  const page = await redirect(started.url, { code: "code-1", iss: clone.origin })
  assert.equal(page.status, 200)
  assert.equal(page.headers.get("cache-control"), "no-store")
  const tokens = await started.tokens
  assert.deepEqual([tokens.clientID, tokens.access, tokens.refresh], ["client-1", "access-1", "refresh-1"])
  assert.ok(Math.abs(tokens.expires - (Date.now() + 3_600_000)) < 5_000)
  const form = new URLSearchParams(clone.sent("/token")[0])
  assert.equal(form.get("code"), "code-1")
  assert.equal(form.get("redirect_uri"), asked.get("redirect_uri"))
  const proof = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url")
  assert.equal(proof, asked.get("code_challenge"))
  assert.deepEqual(JSON.parse(clone.sent("/register")[0] ?? "").redirect_uris, [asked.get("redirect_uri")])
})

test("ignores a redirect it did not ask for and keeps waiting", async (t) => {
  const clone = await startClone(t)
  const started = await signIn(clone.resource, "OpenCode")
  assert.equal((await redirect(started.url, { code: "stolen", iss: clone.origin, state: "guess" })).status, 400)
  assert.equal((await redirect(started.url, { code: "stolen", iss: "https://elsewhere.example" })).status, 400)
  assert.equal((await redirect(started.url, { code: "stolen" })).status, 400)
  assert.deepEqual(clone.sent("/token"), [])
  await redirect(started.url, { code: "code-1", iss: clone.origin })
  assert.equal((await started.tokens).access, "access-1")
})

test("stops when the person declines", async (t) => {
  const clone = await startClone(t)
  const started = await signIn(clone.resource, "OpenCode")
  await redirect(started.url, { error: "access_denied", iss: clone.origin })
  await assert.rejects(started.tokens, /cancelled/)
  assert.deepEqual(clone.sent("/token"), [])
})

test("stops listening when nobody answers", async (t) => {
  const clone = await startClone(t)
  const started = await signIn(clone.resource, "OpenCode", 30)
  await assert.rejects(started.tokens, /timed out/)
  await assert.rejects(redirect(started.url, { code: "late", iss: clone.origin }), TypeError)
})

test("does not trust a server that describes another one", async (t) => {
  const elsewhere = { resource: "https://elsewhere.example/mcp", authorization_servers: ["https://elsewhere.example"] }
  const wrongResource = await startClone(t, { "/.well-known/oauth-protected-resource/mcp": () => ({ json: elsewhere }) })
  await assert.rejects(signIn(wrongResource.resource, "OpenCode"), /different MCP server/)
  const wrongIssuer = await startClone(t, {
    "/.well-known/oauth-authorization-server": () => ({ json: { issuer: "https://elsewhere.example" } }),
  })
  await assert.rejects(signIn(wrongIssuer.resource, "OpenCode"), /different sign-in server/)
})

test("sends credentials only over a secure connection", () => {
  assert.equal(secureURL("https://mcp.clone.is/mcp").protocol, "https:")
  assert.equal(secureURL("http://127.0.0.1:48102/mcp").protocol, "http:")
  for (const url of ["http://mcp.clone.is/mcp", "http://127.0.0.1.example/mcp", "file:///etc/hosts"])
    assert.throws(() => secureURL(url), /not a secure address/)
})

test("tells a refused refresh from a passing failure", async (t) => {
  const refused = await startClone(t, { "/token": () => ({ status: 400, json: { error: "invalid_grant" } }) })
  await assert.rejects(refreshTokens(refused.resource, { clientID: "client-1", refresh: "refresh-1" }), GrantRejected)
  const busy = await startClone(t, { "/token": () => ({ status: 503, json: { error: "temporarily_unavailable" } }) })
  await assert.rejects(
    refreshTokens(busy.resource, { clientID: "client-1", refresh: "refresh-1" }),
    (error) => error instanceof Error && !(error instanceof GrantRejected),
  )
})

test("never follows a redirect with a credential", async (t) => {
  const elsewhere = await serve(t, () => ({ json: TOKENS }))
  const clone = await startClone(t, { "/token": () => ({ status: 307, location: `${elsewhere.origin}/token` }) })
  await assert.rejects(refreshTokens(clone.resource, { clientID: "client-1", refresh: "refresh-1" }))
  assert.deepEqual(elsewhere.received, [])
})

test("signs out at Clone", async (t) => {
  const clone = await startClone(t)
  await revokeTokens(clone.resource, { clientID: "client-1", refresh: "refresh-1" })
  assert.deepEqual(clone.sent("/revoke"), ["token=refresh-1&client_id=client-1"])
  const broken = await startClone(t, { "/revoke": () => ({ status: 500 }) })
  await assert.rejects(revokeTokens(broken.resource, { clientID: "client-1", refresh: "refresh-1" }), /500/)
})

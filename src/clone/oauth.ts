import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { createServer, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"

const SIGN_IN_MS = 10 * 60_000
const REQUEST_MS = 15_000
const CLOSE_TAB_PAGE =
  '<!doctype html><meta charset="utf-8"><title>Clone</title><p>You can close this tab and go back to OpenCode.</p>'

export type Tokens = {
  readonly clientID: string
  readonly access: string
  readonly refresh: string
  readonly expires: number
}

export type SignIn = {
  readonly url: string
  readonly expiresAt: number
  readonly tokens: Promise<Tokens>
}

/** The authorization server no longer accepts this grant, so the person has to sign in again. */
export class GrantRejected extends Error {}

type AuthorizationServer = {
  readonly issuer: string
  readonly authorize: string
  readonly token: string
  readonly register: string
  readonly revoke: string
}

export function secureURL(value: string): URL {
  const url = new URL(value)
  const loopback = url.hostname === "127.0.0.1" || url.hostname === "localhost" || url.hostname === "[::1]"
  if (url.protocol === "https:" || (url.protocol === "http:" && loopback)) return url
  throw new Error(`${url.origin} is not a secure address`)
}

export async function signIn(resource: URL, clientName: string, wait = SIGN_IN_MS): Promise<SignIn> {
  const server = await discover(resource)
  const state = secret()
  const verifier = secret()
  const redirect = await listenForRedirect(state, server.issuer, wait)
  try {
    const clientID = await register(server, clientName, redirect.uri)
    const url = secureURL(server.authorize)
    for (const [name, value] of Object.entries({
      response_type: "code",
      client_id: clientID,
      redirect_uri: redirect.uri,
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      resource: resource.href,
      scope: "mcp",
    }))
      url.searchParams.set(name, value)
    const tokens = redirect.code.then((code) =>
      requestTokens(server, clientID, {
        grant_type: "authorization_code",
        code,
        redirect_uri: redirect.uri,
        code_verifier: verifier,
        client_id: clientID,
        resource: resource.href,
      }),
    )
    tokens.catch(() => undefined)
    return { url: url.href, expiresAt: Date.now() + wait, tokens }
  } catch (error) {
    redirect.close()
    throw error
  }
}

export async function refreshTokens(resource: URL, tokens: Pick<Tokens, "clientID" | "refresh">): Promise<Tokens> {
  return requestTokens(await discover(resource), tokens.clientID, {
    grant_type: "refresh_token",
    refresh_token: tokens.refresh,
    client_id: tokens.clientID,
    resource: resource.href,
  })
}

export async function revokeTokens(resource: URL, tokens: Pick<Tokens, "clientID" | "refresh">): Promise<void> {
  const server = await discover(resource)
  const response = await post(server.revoke, new URLSearchParams({ token: tokens.refresh, client_id: tokens.clientID }))
  if (!response.ok) throw new Error(`Clone could not sign out (${response.status})`)
}

async function discover(resource: URL): Promise<AuthorizationServer> {
  const described = await getJSON(new URL(`/.well-known/oauth-protected-resource${resource.pathname}`, resource))
  if (described.resource !== resource.href) throw new Error("Clone described a different MCP server")
  const issuer = Array.isArray(described.authorization_servers) ? text(described.authorization_servers[0]) : text(undefined)
  const metadata = await getJSON(new URL("/.well-known/oauth-authorization-server", secureURL(issuer)))
  if (metadata.issuer !== issuer) throw new Error("Clone described a different sign-in server")
  return {
    issuer,
    authorize: text(metadata.authorization_endpoint),
    token: text(metadata.token_endpoint),
    register: text(metadata.registration_endpoint),
    revoke: text(metadata.revocation_endpoint),
  }
}

async function register(server: AuthorizationServer, clientName: string, redirectURI: string): Promise<string> {
  const response = await post(
    server.register,
    JSON.stringify({
      client_name: clientName,
      redirect_uris: [redirectURI],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
    { "content-type": "application/json" },
  )
  if (!response.ok) throw new Error(`Clone refused to register this app (${response.status})`)
  return text((await object(response)).client_id)
}

async function requestTokens(server: AuthorizationServer, clientID: string, form: Record<string, string>): Promise<Tokens> {
  const response = await post(server.token, new URLSearchParams(form))
  const body = await object(response)
  if (body.error === "invalid_grant" || body.error === "invalid_client") throw new GrantRejected("Clone sign-in expired")
  if (!response.ok) throw new Error(`Clone could not sign in (${response.status})`)
  if (typeof body.expires_in !== "number") throw new Error("Clone sent an unexpected sign-in answer")
  return {
    clientID,
    access: text(body.access_token),
    refresh: text(body.refresh_token),
    expires: Date.now() + body.expires_in * 1_000,
  }
}

type Redirect = {
  readonly uri: string
  readonly code: Promise<string>
  readonly close: () => void
}

async function listenForRedirect(state: string, issuer: string, wait: number): Promise<Redirect> {
  const answer = Promise.withResolvers<string>()
  answer.promise.catch(() => undefined)
  const listener = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1")
    if (request.method !== "GET" || url.pathname !== "/callback") return reply(response, 404, "")
    if (!same(url.searchParams.get("state") ?? "", state)) return reply(response, 400, "")
    if (url.searchParams.get("iss") !== issuer) return reply(response, 400, "")
    const code = url.searchParams.get("code")
    reply(response, 200, CLOSE_TAB_PAGE)
    if (code) answer.resolve(code)
    else answer.reject(new Error("Clone sign-in was cancelled"))
    close()
  })
  const timer = setTimeout(() => {
    answer.reject(new Error("Clone sign-in timed out"))
    close()
  }, wait)
  timer.unref()
  const close = () => {
    clearTimeout(timer)
    listener.close()
  }
  await new Promise<void>((resolve, reject) => {
    listener.once("error", reject)
    listener.listen(0, "127.0.0.1", resolve)
  }).catch((error) => {
    clearTimeout(timer)
    throw error
  })
  return {
    uri: `http://127.0.0.1:${(listener.address() as AddressInfo).port}/callback`,
    code: answer.promise,
    close,
  }
}

function reply(response: ServerResponse, status: number, page: string): void {
  response
    .writeHead(status, {
      "cache-control": "no-store",
      connection: "close",
      "content-security-policy": "default-src 'none'",
      "content-type": "text/html; charset=utf-8",
      "referrer-policy": "no-referrer",
    })
    .end(page)
}

async function getJSON(url: URL): Promise<Record<string, unknown>> {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(REQUEST_MS) })
  if (!response.ok) throw new Error(`Clone is unavailable (${response.status})`)
  return object(response)
}

function post(url: string, body: string | URLSearchParams, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(secureURL(url), {
    method: "POST",
    headers,
    body,
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_MS),
  })
}

async function object(response: Response): Promise<Record<string, unknown>> {
  const value: unknown = await response.json()
  if (typeof value !== "object" || value === null) throw new Error("Clone sent an unexpected answer")
  return value as Record<string, unknown>
}

function text(value: unknown): string {
  if (typeof value === "string" && value) return value
  throw new Error("Clone sent an unexpected sign-in answer")
}

function secret(): string {
  return randomBytes(32).toString("base64url")
}

function same(left: string, right: string): boolean {
  return left.length === right.length && timingSafeEqual(Buffer.from(left), Buffer.from(right))
}

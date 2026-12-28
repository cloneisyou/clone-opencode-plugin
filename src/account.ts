import type { Credential, Plugin } from "@opencode/plugin"
import { callTool, type ToolResult } from "./clone/mcp.ts"
import { GrantRejected, refreshTokens, revokeTokens, signIn, type Tokens } from "./clone/oauth.ts"

const INTEGRATION = "clone"
const METHOD = "browser"

export type Account = {
  readonly connect: () => Promise<string>
  readonly call: (name: string, input: Record<string, unknown>) => Promise<ToolResult>
}

/** Keeps the person's Clone sign-in in OpenCode's own credential store and calls Clone with it. */
export async function registerAccount(ctx: Plugin.Context, server: URL): Promise<Account> {
  await ctx.integration.transform((editor) => {
    editor.update(INTEGRATION, (integration) => {
      integration.name = "Clone"
    })
    editor.method.update({
      integrationID: INTEGRATION,
      method: { id: METHOD, type: "oauth", label: "Clone account" },
      authorize: async () => {
        const started = await signIn(server, "OpenCode")
        return {
          mode: "auto",
          url: started.url,
          instructions: "Allow OpenCode in your browser to connect your Clone account.",
          expiresAt: started.expiresAt,
          callback: started.tokens.then(toCredential),
        }
      },
      refresh: (credential) =>
        refreshTokens(server, toTokens(credential)).then(toCredential, (error: unknown) => {
          if (error instanceof GrantRejected) return signedOut(credential)
          throw error
        }),
      revoke: (credential) => revokeTokens(server, toTokens(credential)),
    })
  })

  const workingConnection = async () => {
    const { data } = await ctx.integration.get({ integrationID: INTEGRATION })
    const [connection] = data.connections
    return connection?.status ? undefined : connection
  }

  return {
    connect: async () => {
      const attempt = await ctx.integration.oauth.connect({ integrationID: INTEGRATION, methodID: METHOD })
      return attempt.data.url
    },
    call: async (name, input) => {
      const connection = await workingConnection()
      if (!connection) return { status: "unauthorized" }
      const credential = await ctx.integration.connection.resolve(connection)
      const access = credential?.type === "oauth" ? credential.access : ""
      const result = access
        ? await callTool({ server, access, name, arguments: input })
        : ({ status: "unauthorized" } as const)
      if (result.status === "unauthorized")
        await ctx.integration.connection.status({
          integrationID: INTEGRATION,
          connection,
          status: { status: "needs_auth", message: "Sign in to Clone again." },
        })
      return result
    },
  }
}

function toCredential(tokens: Tokens): Credential.OAuth {
  return {
    type: "oauth",
    methodID: METHOD as Credential.OAuth["methodID"],
    access: tokens.access,
    refresh: tokens.refresh,
    expires: tokens.expires,
    metadata: { clientID: tokens.clientID },
  }
}

function toTokens(credential: Credential.OAuth): Pick<Tokens, "clientID" | "refresh"> {
  return { clientID: String(credential.metadata?.clientID), refresh: credential.refresh }
}

function signedOut(credential: Credential.OAuth): Credential.OAuth {
  return { ...credential, access: "", refresh: "", expires: 0, metadata: { ...credential.metadata, rejected: true } }
}

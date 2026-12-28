import type { Answer, Previous } from "./suggestion.ts"

const SUGGEST_SECONDS = 60

type Methods = {
  suggest: { input: { sessionID: string; previous?: Previous }; output: Answer }
  connect: { input: object; output: { url: string } }
}

/** The plugin's server half, reached over OpenCode's plugin RPC. */
export function createService(Server: ServerService) {
  const call = async <Name extends keyof Methods>(
    method: Name,
    input: Methods[Name]["input"],
    options: ServerRequestOptions,
  ): Promise<Methods[Name]["output"] | undefined> => {
    const response = await Server.RpcAsync<{ output: Methods[Name]["output"] }>("clone", method, input, options)
    if (!response.ok) console.warn(`clone.${method} failed: ${response.status} ${response.error ?? response.text}`)
    return response.ok ? response.json?.output : undefined
  }

  return {
    async suggest(session: Session, previous: Previous | undefined): Promise<Answer> {
      const input = previous ? { sessionID: session.id, previous } : { sessionID: session.id }
      return (await call("suggest", input, { ...placeOf(session), timeout: SUGGEST_SECONDS })) ?? { status: "unavailable" }
    },
    async signInURL(place: ServerRequestOptions): Promise<string | undefined> {
      return (await call("connect", {}, place))?.url
    },
  }
}

export function placeOf(session: Session): ServerRequestOptions {
  return { directory: session.directory, server: session.serverId }
}

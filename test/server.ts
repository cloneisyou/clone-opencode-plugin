import { createServer, type IncomingMessage } from "node:http"
import type { AddressInfo } from "node:net"
import type { TestContext } from "node:test"

export type Received = { readonly path: string; readonly headers: IncomingMessage["headers"]; readonly body: string }
export type Reply = { readonly status?: number; readonly json?: unknown; readonly body?: string; readonly location?: string }

/** A local HTTP server that lives as long as one test and remembers what it was sent. */
export async function serve(t: TestContext, answer: (request: Received, origin: string) => Reply) {
  const received: Received[] = []
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk)
    const seen = { path: request.url ?? "", headers: request.headers, body: Buffer.concat(chunks).toString() }
    received.push(seen)
    const reply = answer(seen, origin)
    response.writeHead(reply.status ?? 200, reply.location ? { location: reply.location } : {})
    response.end(reply.body ?? JSON.stringify(reply.json ?? {}))
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  return { origin, received }
}

import plugin from "@opencode/plugin"
import { createNotices } from "./notices.ts"
import { createService, placeOf } from "./service.ts"
import { addSettings } from "./settings.ts"
import {
  answered,
  finished,
  inserted,
  type Previous,
  RESTING,
  resting,
  shown,
  signedIn,
  type State,
} from "./suggestion.ts"

type AccountSwitched = { readonly integrationID: string; readonly credentialID: string | null }

export default plugin.defineWindow((ctx) => {
  const { Composer, I18n, Server, Sessions, Store, System, Toast } = ctx.services
  const service = createService(Server)
  const notices = createNotices(ctx)
  const enabled = Store.Value("enabled", true)
  const states = new Map<string, State>()

  const stateOf = (sessionID: string) => states.get(sessionID) ?? RESTING

  const promptSession = () => {
    const session = Sessions.Routed()
    return session && !session.parentId ? session : undefined
  }

  const connect = async (place: ServerRequestOptions) => {
    const url = await service.signInURL(place)
    if (url) System.OpenExternal(url)
    else Toast.Error(I18n.T("connect.failed"))
  }

  const ask = async (session: Session, previous: Previous | undefined) => {
    const asking: State = { at: "asking" }
    states.set(session.id, asking)
    const answer = await service.suggest(session, previous)
    if (states.get(session.id) !== asking) return
    states.set(session.id, answered(answer))
    notices.answered(answer, () => connect(placeOf(session)))
    refresh()
  }

  const refresh = () => {
    const session = promptSession()
    if (!session || !enabled.Get() || !Composer.IsEmpty()) return
    const state = stateOf(session.id)
    if (state.at === "finished") ask(session, state.previous)
    if (state.at !== "offered") return
    states.set(session.id, shown(state))
    Composer.SetGhostText(state.suggestion.text, { kind: "suggestion" })
  }

  const visibleOffer = () => {
    const session = promptSession()
    const ready = enabled.Get() && Composer.Focused() && Composer.IsEmpty() && !Composer.Composing()
    const state = session && ready ? stateOf(session.id) : RESTING
    return session && state.at === "offered" && state.seen ? { session, suggestion: state.suggestion } : undefined
  }

  Server.OnEvent<{ sessionID: string }>("session.execution.", { server: "*" }).Connect(({ type, data }) => {
    const next = type === "session.execution.succeeded" ? finished : resting
    states.set(data.sessionID, next(stateOf(data.sessionID)))
    refresh()
  })
  Server.OnEvent<{ sessionID: string }>("session.revert.", { server: "*" }).Connect(({ data }) => {
    states.delete(data.sessionID)
  })
  Composer.Submitted.Connect((event) => {
    if (event.sessionId) states.set(event.sessionId, resting(stateOf(event.sessionId)))
  })
  Composer.TextChanged.Connect(refresh)
  Sessions.RoutedChanged.Connect(refresh)
  enabled.Changed.Connect((on) => (on ? refresh() : Composer.ClearGhostText()))
  Server.OnEvent<AccountSwitched>("credential.switched", { server: "*" }).Connect(({ data }) => {
    if (data.integrationID !== "clone") return
    if (data.credentialID) {
      notices.signedIn()
      for (const [id, state] of states) states.set(id, signedIn(state))
      refresh()
    } else {
      notices.disconnected()
      states.clear()
      Composer.ClearGhostText()
    }
  })

  ctx.AddCommand({
    id: "accept",
    title: I18n.T("accept"),
    section: "prompt",
    bind: "tab",
    editable: true,
    hidden: true,
    run: () => {
      const offer = visibleOffer()
      if (!offer) return false
      states.set(offer.session.id, inserted(stateOf(offer.session.id)))
      Composer.InsertText(offer.suggestion.text)
    },
  })
  addSettings(ctx, enabled, () => connect({ directory: Composer.Directory() }))
})

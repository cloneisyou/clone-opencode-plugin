import type { Answer } from "./suggestion.ts"

type Stopped = "signed_out" | "quota_exceeded"

/** Says once why suggestions stopped, and stays quiet until they work again. */
export function createNotices(ctx: WindowContext) {
  const { I18n, Store, Toast } = ctx.services
  const told = Store.Value<Stopped | "nothing">("told", "nothing")

  const tell = (stopped: Stopped, actions?: ToastAction[]) => {
    if (told.Get() === stopped) return
    told.Set(stopped)
    Toast.Show({
      title: I18n.T(`${stopped}.title`),
      description: I18n.T(`${stopped}.description`),
      duration: 12,
      actions,
    })
  }

  return {
    answered(answer: Answer, connect: () => void) {
      if (answer.status === "suggested") told.Set("nothing")
      if (answer.status === "signed_out") tell("signed_out", [{ label: I18n.T("connect"), run: connect }])
      if (answer.status === "quota_exceeded") tell("quota_exceeded")
    },
    signedIn: () => told.Set("nothing"),
    disconnected: () => told.Set("signed_out"),
  }
}

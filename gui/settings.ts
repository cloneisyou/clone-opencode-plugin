import ui from "@opencode/ui"

type Integration = {
  readonly data: { readonly connections: readonly { readonly status?: object }[] }
}

export function addSettings(ctx: WindowContext, enabled: StoreValue<boolean>, connect: () => Promise<void>) {
  const { Composer, I18n, Server } = ctx.services
  const accountChanged = ctx.CreateSignal()
  for (const events of ["credential.", "integration."]) Server.OnEvent(events).Connect(() => accountChanged.Fire())

  const accountRow = () => {
    const path = `/api/integration/clone?location[directory]=${Server.EncodeUri(Composer.Directory())}`
    const connections = Server.Resource<Integration>(path, accountChanged.Version()).json?.data.connections
    const connected = connections?.[0] !== undefined && !connections[0].status
    return ui.settingsRow(
      {
        id: "account",
        title: I18n.T("account.title"),
        description: connections && I18n.T(connected ? "account.connected" : "account.disconnected"),
      },
      connections && !connected
        ? ui.button({ key: "connect", text: I18n.T("connect"), variant: "neutral", onPress: connect })
        : undefined,
    )
  }

  const enabledRow = () =>
    ui.settingsRow(
      { id: "enabled", title: I18n.T("enabled.title"), description: I18n.T("enabled.description") },
      ui.switch({
        key: "enabled",
        label: I18n.T("enabled.title"),
        checked: enabled.Get(),
        onChange: (event) => enabled.Set(event.checked === true),
      }),
    )

  ctx.AddSettingsPage({
    id: "clone",
    title: "Clone",
    description: I18n.T("settings.description"),
    entries: [
      { id: "account", title: I18n.T("account.title") },
      { id: "enabled", title: I18n.T("enabled.title"), description: I18n.T("enabled.description") },
    ],
    render: () => ui.settingsList({ key: "clone" }, [accountRow(), enabledRow()]),
  })
}

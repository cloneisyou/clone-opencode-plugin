# Clone for OpenCode

When OpenCode Desktop finishes a turn, Clone suggests your next prompt in gray in the empty prompt box. Press Tab to insert it, then edit or send it. Suggestions come from your own Clone account and use its weekly Clones.

Clone holds a suggestion back when it is not confident, so many turns end without one.

## Install

1. Add `opencode-clone` to `~/.config/opencode/opencode.jsonc`:

   ```jsonc
   {
     "$schema": "https://opencode.ai/config.json",
     "plugins": ["opencode-clone"]
   }
   ```

2. Reopen OpenCode Desktop and enable the plugin when it asks.
3. Open Settings → Clone, choose **Connect**, then sign in and allow access in your browser. Turn on Clone profile, CLONES.md and Goals there if suggestions should use them.

To pause suggestions, turn off **Suggest my next prompt** in Settings → Clone. To disconnect, run `/connect`, choose Clone and remove the account from its `…` menu. Then check [Connected apps](https://clone.is/connect-clone): OpenCode 2.6.7 can leave the connection open on Clone's side.

## What is sent to Clone

Nothing is sent until you connect, or while suggestions are turned off. After a turn succeeds in the open session and the prompt box is empty, the plugin sends:

- Your prompts and the last answer of each turn: up to 20 recent messages of up to 4,000 characters each.
- Whether you used, edited or skipped the previous suggestion, and what you sent instead.

Tool output, reasoning and attached files are never sent. Text that looks like an API key, token or password is replaced with `[hidden]`, but not every secret can be recognized. Your sign-in is kept in OpenCode's own credential store.

## Limits

- Tested with OpenCode Desktop 2.6.7 on macOS only. The terminal version of OpenCode does not show suggestions.
- Sign-in works only when the OpenCode server runs on this computer.
- Clone allows 30 calls a minute per app, so suggestions can pause briefly after many quick turns. The OpenCode server log says why a suggestion is missing.

## License

MIT

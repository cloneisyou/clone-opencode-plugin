const HIDDEN = "[hidden]"

const TOKENS: readonly RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g,
  /\b(?:sk|pk|rk)[-_][\w-]{16,}/g,
  /\bgh[opsur]_\w{20,}/g,
  /\bgithub_pat_\w{20,}/g,
  /\bglpat-[\w-]{16,}/g,
  /\bxox[abeoprs]-[\w-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[\w-]{35}/g,
  /(?<=\b(?:Bearer|Basic) )[\w+/=.~-]{16,}/g,
]
const ASSIGNED = /((?:password|passwd|secret|token|api_?key)\w*["']?\s*[:=]\s*["']?)[^\s"',;]{8,}/gi

export function withoutSecrets(text: string): string {
  return TOKENS.reduce((hidden, token) => hidden.replace(token, HIDDEN), text).replace(ASSIGNED, `$1${HIDDEN}`)
}

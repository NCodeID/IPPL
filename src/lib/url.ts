const ALLOWED_PROTOCOLS = new Set(['http:', 'https:'])

/** Returns the URL only when it parses and uses http(s); otherwise null. */
export function safeExternalUrl(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return ALLOWED_PROTOCOLS.has(url.protocol) ? url.toString() : null
  } catch {
    return null
  }
}

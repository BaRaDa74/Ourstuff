// Invite links carry the code in the hash, e.g. https://example.com/#/join/3635F6EF11.
// A path (/join/CODE) would need the host to rewrite it to index.html, and a plain
// static host or a file on disk cannot do that — the hash never reaches the server,
// so the same link works from a hosted build, a laptop, or a file opened off a phone.

const JOIN = /^#\/?join\/([a-z0-9]{6,32})$/i

/** Pulls the invite code out of a link's hash, or null if it is not an invite link. */
export function inviteCodeFromHash(hash: string): string | null {
  const match = JOIN.exec(hash.trim())
  return match ? match[1].toUpperCase() : null
}

/**
 * The link to send someone. Falls back to the bare code when there is no usable
 * origin — an app opened from a file has origin "null" and cannot produce a link.
 */
export function inviteLink(origin: string, code: string): string {
  const clean = code.trim().toUpperCase()
  if (!/^https?:\/\//i.test(origin)) return clean
  return `${origin.replace(/\/+$/, '')}/#/join/${clean}`
}

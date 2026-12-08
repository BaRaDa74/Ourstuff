export function uid(): string {
  return crypto.randomUUID()
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function clampTitle(value: string, max = 200): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, max)
}

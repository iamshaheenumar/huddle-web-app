// Parsing for what the "Log to Huddle" shortcut sends. Shortcuts formats the
// Transaction amount with the device's locale, so it may arrive as a number,
// "42.50", "AED 42.50", "42,50" or "1,234.50".

export type ParsedAmount = { amount: number; currency: string | null }

export function parseAmount(raw: unknown): ParsedAmount | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? { amount: raw, currency: null } : null
  if (typeof raw !== 'string') return null

  const currency = raw.toUpperCase().match(/\b([A-Z]{3})\b/)?.[1] ?? null
  // The first run of digits; a symbol like "د.إ." carries dots of its own.
  let n = raw.match(/\d[\d.,]*/)?.[0].replace(/[.,]+$/, '')
  if (!n) return null

  const lastComma = n.lastIndexOf(',')
  const lastDot = n.lastIndexOf('.')
  if (lastComma > -1 && lastDot > -1) {
    // Whichever comes last is the decimal mark.
    n = lastComma > lastDot ? n.replace(/\./g, '').replace(',', '.') : n.replace(/,/g, '')
  } else if (lastComma > -1) {
    // "42,50" is a decimal; "1,234" is thousands.
    n = /,\d{1,2}$/.test(n) && n.split(',').length === 2 ? n.replace(',', '.') : n.replace(/,/g, '')
  }

  const amount = Number(n)
  return Number.isFinite(amount) ? { amount, currency } : null
}

// A date the shortcut sends, or null to use the time it arrived.
export function parsePaidAt(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null
  const t = Date.parse(raw)
  if (Number.isNaN(t)) return null
  // Ignore clocks far off from now; the arrival time is closer to the truth.
  if (Math.abs(Date.now() - t) > 3 * 24 * 60 * 60 * 1000) return null
  return new Date(t).toISOString()
}

export const text = (raw: unknown, max: number): string | null =>
  typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, max) : null

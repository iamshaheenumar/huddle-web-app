// Parsing for what the Apple Pay Shortcuts automation sends. Shortcuts formats the
// Transaction amount with the device's locale, so it may arrive as a number,
// "42.50", "AED 42.50", "AED42.50", "$42.50", "42,50 €", "1,234.50" or
// "1 234,50".

// currency: an ISO code; UNKNOWN_CURRENCY when the amount carried a symbol we
// can't place (so it waits in To review rather than being logged as AED);
// null when the amount was a bare number.
export type ParsedAmount = { amount: number; currency: string | null }

export const UNKNOWN_CURRENCY = 'XXX'

// Symbols iOS uses for common currencies. "$" alone is read as USD: an
// AED-region phone writes AED as "AED" or "د.إ.", never "$".
const SYMBOLS: [RegExp, string][] = [
  [/د\.?\s?إ/, 'AED'],
  [/ر\.?\s?ع/, 'OMR'],
  [/ر\.?\s?س/, 'SAR'],
  [/ر\.?\s?ق/, 'QAR'],
  [/د\.?\s?ك/, 'KWD'],
  [/د\.?\s?ب/, 'BHD'],
  [/US\$/i, 'USD'],
  [/£/, 'GBP'],
  [/€/, 'EUR'],
  [/₹/, 'INR'],
  [/¥/, 'JPY'],
  [/\$/, 'USD'],
]

function currencyOf(raw: string): string | null {
  // An ISO code may touch the digits ("AED42.50"), so no \b on that side.
  const code = raw.toUpperCase().match(/(?:^|[^A-Z])([A-Z]{3})(?![A-Z])/)?.[1]
  if (code) return code
  for (const [re, iso] of SYMBOLS) if (re.test(raw)) return iso
  // Anything besides digits, separators, spaces and a sign is a symbol we don't know.
  return /[^\d.,\s  ‏‎'+-]/.test(raw) ? UNKNOWN_CURRENCY : null
}

export function parseAmount(raw: unknown): ParsedAmount | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? { amount: raw, currency: null } : null
  if (typeof raw !== 'string') return null

  const currency = currencyOf(raw)
  // Spaces, no-break spaces and apostrophes group thousands in some locales.
  const compact = raw.replace(/(\d)[\s  ']+(?=\d)/g, '$1')
  // The first run of digits; a symbol like "د.إ." carries dots of its own.
  const match = compact.match(/(-?)\s*(\d[\d.,]*)/)
  if (!match) return null
  let n = match[2].replace(/[.,]+$/, '')

  const lastComma = n.lastIndexOf(',')
  const lastDot = n.lastIndexOf('.')
  if (lastComma > -1 && lastDot > -1) {
    // Whichever comes last is the decimal mark.
    n = lastComma > lastDot ? n.replace(/\./g, '').replace(',', '.') : n.replace(/,/g, '')
  } else if (lastComma > -1) {
    // "42,50" is a decimal; "1,234" is thousands.
    n = /,\d{1,2}$/.test(n) && n.split(',').length === 2 ? n.replace(',', '.') : n.replace(/,/g, '')
  } else if (n.split('.').length > 2) {
    // "1.234.567" can only be thousands.
    n = n.replace(/\./g, '')
  }

  // A minus sign is kept, so a refund is refused rather than logged as spending.
  const amount = Number(match[1] + n)
  return Number.isFinite(amount) ? { amount, currency } : null
}

// A date the shortcut sends, or null to use the time it arrived. Only dates
// that say their offset ("…Z", "…+04:00") are trusted: the server runs in UTC,
// so "2026-12-11 22:30" would otherwise be read four hours late.
export function parsePaidAt(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw.trim())) return null
  const t = Date.parse(raw)
  if (Number.isNaN(t)) return null
  // Ignore clocks far off from now; the arrival time is closer to the truth.
  if (Math.abs(Date.now() - t) > 3 * 24 * 60 * 60 * 1000) return null
  return new Date(t).toISOString()
}

export const text = (raw: unknown, max: number): string | null =>
  typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, max) : null

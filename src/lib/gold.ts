// Gold debts: amounts in grams of gold of one karat, valued in AED at the
// latest price that /api/gold-price saved.

export const GOLD_KARATS = [24, 22, 21, 18] as const
export type GoldKarat = (typeof GOLD_KARATS)[number]

// Grams, like money, are kept to 2 decimal places (numeric(12,2) on the server).
export const roundGrams = (n: number) => Math.round(n * 100) / 100

// "32.5 g": up to 2 decimals, so 50 g stays "50 g".
export function fmtGrams(n: number) {
  return `${n.toLocaleString('en-AE', { maximumFractionDigits: 2 })} g`
}

// "480.50": a price per gram keeps its fils.
export function fmtRate(n: number) {
  return n.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// What a /api/gold-price reply carries: the price of a gram of 24K gold in AED,
// and when the source priced it. Other karats are worked out by purity.
export type GoldPrice = { gram24k: number; pricedAt: string }

export function perGram(price: GoldPrice, karat: number) {
  return Math.round(price.gram24k * (karat / 24) * 100) / 100
}

// AED value of some grams at the latest price, or null with no price.
export function goldValue(grams: number, karat: number, price: GoldPrice | null | undefined) {
  return price ? Math.round(grams * perGram(price, karat) * 100) / 100 : null
}

// "updated 2h ago" for the price card.
export function priceAge(pricedAt: string, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - new Date(pricedAt).getTime()) / 60000))
  if (minutes < 60) return minutes <= 1 ? 'just now' : `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `${hours}h ago`
  return `${Math.round(hours / 24)} days ago`
}

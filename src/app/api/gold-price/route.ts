import { createAdminClient } from '@/lib/supabase/admin'

// The latest price of a gram of 24K gold in AED, for valuing gold debts. The
// price is kept in public.gold_prices (supabase/schema.sql) and fetched from
// GoldAPI.io at most every 6 hours, or every hour after a failed try, so the
// free plan (150 calls a month) is never used up. Needs GOLDAPI_KEY; without
// it, or when GoldAPI fails, the last saved price is returned (or price: null).
// Reply: { price: { gram24k, pricedAt } | null, source: 'goldapi.io' }

export const dynamic = 'force-dynamic'

const FRESH_MS = 6 * 60 * 60 * 1000
const RETRY_MS = 60 * 60 * 1000
const TROY_OUNCE_GRAMS = 31.1034768

type Row = { gram_24k: number | string | null; priced_at: string | null; checked_at: string; last_error: string | null }

export async function GET() {
  const supabase = createAdminClient()
  const { data: row, error } = await supabase.from('gold_prices').select('gram_24k, priced_at, checked_at, last_error').eq('currency', 'AED').maybeSingle<Row>()
  if (error) {
    console.error('gold_prices read failed', error.code, error.message)
    return reply(null)
  }

  const key = process.env.GOLDAPI_KEY?.trim()
  const checkedAt = row ? new Date(row.checked_at).getTime() : 0
  const wait = row?.gram_24k && !row.last_error ? FRESH_MS : RETRY_MS
  if (!key || Date.now() - checkedAt < wait) return reply(row)

  // Claim this refresh, so requests arriving together make one call.
  const { data: claimed } = await supabase
    .from('gold_prices')
    .update({ checked_at: new Date().toISOString() })
    .eq('currency', 'AED')
    .eq('checked_at', row?.checked_at ?? '1970-01-01T00:00:00+00:00')
    .select('currency')
  if (!claimed?.length) return reply(row)

  const fetched = await fetchGoldApi(key)
  if ('error' in fetched) {
    console.error('GoldAPI fetch failed', fetched.error)
    await supabase.from('gold_prices').update({ last_error: fetched.error }).eq('currency', 'AED')
    return reply(row)
  }
  const next = { gram_24k: fetched.gram24k, priced_at: fetched.pricedAt, last_error: null }
  const { error: saveError } = await supabase.from('gold_prices').update(next).eq('currency', 'AED')
  if (saveError) console.error('gold_prices save failed', saveError.code, saveError.message)
  return reply({ ...next, checked_at: new Date().toISOString() })
}

async function fetchGoldApi(key: string): Promise<{ gram24k: number; pricedAt: string } | { error: string }> {
  try {
    const res = await fetch('https://www.goldapi.io/api/XAU/AED', {
      headers: { 'x-access-token': key, accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return { error: `HTTP ${res.status}` }
    const body = await res.json() as Record<string, unknown>
    if (typeof body.currency === 'string' && body.currency.toUpperCase() !== 'AED') return { error: `currency ${body.currency}` }
    const gram = num(body.price_gram_24k) ?? (num(body.price) !== null ? num(body.price)! / TROY_OUNCE_GRAMS : null)
    // A gram of 24K gold is worth a few hundred dirhams; anything far off is a bad reply.
    if (gram === null || gram < 50 || gram > 5000) return { error: 'no usable price' }
    const ts = num(body.timestamp)
    const pricedAt = ts ? new Date(ts * 1000).toISOString() : new Date().toISOString()
    return { gram24k: Math.round(gram * 10000) / 10000, pricedAt }
  } catch (e) {
    return { error: e instanceof Error ? e.name : 'fetch failed' }
  }
}

function num(v: unknown) {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

function reply(row: Pick<Row, 'gram_24k' | 'priced_at'> | null) {
  const gram24k = row?.gram_24k == null ? null : Number(row.gram_24k)
  const price = gram24k && row?.priced_at ? { gram24k, pricedAt: row.priced_at } : null
  return Response.json({ price, source: 'goldapi.io' }, { headers: { 'cache-control': 'no-store' } })
}

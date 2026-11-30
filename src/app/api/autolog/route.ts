import { createClient } from '@supabase/supabase-js'
import { parseAmount, parsePaidAt, text } from '@/lib/autolog'

// Receives each Apple Pay payment from the "Log to Huddle" shortcut. There is
// no Supabase session: the bearer key is the credential, and autolog_ingest()
// (supabase/schema.sql) checks it, the feature flag and the pause switch.
// Body: { amount, currency?, merchant?, card?, date? }. Amount 0 is the setup test.
export async function POST(request: Request) {
  const key = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (!key) return reply(401, 'missing_key')

  const body = await readBody(request)
  if (!body) return reply(422, 'bad_body')

  const parsed = parseAmount(body.amount)
  if (!parsed || parsed.amount < 0 || parsed.amount > 1_000_000) return reply(422, 'bad_amount')

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await supabase.rpc('autolog_ingest', {
    p_key: key,
    p_amount: parsed.amount,
    p_currency: text(body.currency, 3) ?? parsed.currency ?? 'AED',
    p_merchant: text(body.merchant, 120),
    p_card: text(body.card, 60),
    p_paid_at: parsePaidAt(body.date),
  })

  if (error) {
    if (error.code === '28000') return reply(401, 'unknown_key')
    if (error.code === '42501') return reply(403, error.message === 'Paused' ? 'paused' : 'not_available')
    if (error.code === '22023') return reply(422, 'bad_amount')
    console.error('autolog_ingest failed', error.code, error.message)
    return reply(500, 'error')
  }
  return reply(200, data as string)
}

function reply(status: number, result: string) {
  return Response.json({ result }, { status, headers: { 'cache-control': 'no-store' } })
}

// JSON, or a form body if the shortcut was set up to send one.
async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const raw = await request.text().catch(() => '')
  if (raw.length > 4000) return null
  try {
    const json = JSON.parse(raw)
    return json && typeof json === 'object' && !Array.isArray(json) ? json : null
  } catch {
    const form = new URLSearchParams(raw)
    return form.has('amount') ? Object.fromEntries(form) : null
  }
}

import { createClient } from '@supabase/supabase-js'
import { parseAmount, parsePaidAt, text, UNKNOWN_CURRENCY } from '@/lib/autolog'

// Receives each Apple Pay payment from the Shortcuts automation that setup
// (src/features/autolog/setupFlow) walks people through. There is
// no Supabase session: the bearer key is the credential, and autolog_ingest()
// (supabase/schema.sql) checks it, the feature flag and the pause switch.
// Body: { amount, currency?, merchant?, card?, date? }. Amount 0 is the setup test.
export async function POST(request: Request) {
  const key = request.headers.get('authorization')?.trim().match(/^Bearer\s+(\S+)$/i)?.[1]
  if (!key) return reject(401, 'missing_key', request)

  const body = await readBody(request)
  if (!body) return reject(422, 'bad_body', request)

  // A manual run of the shortcut (the setup test) has no Transaction, so its
  // amount arrives empty: treat that as the 0 test rather than refusing it.
  const parsed = body.amount === '' || body.amount == null ? { amount: 0, currency: null } : parseAmount(body.amount)
  if (!parsed || parsed.amount < 0 || parsed.amount > 1_000_000) {
    return reject(422, 'bad_amount', request, `amount was ${typeof body.amount}`)
  }

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await supabase.rpc('autolog_ingest', {
    p_key: key,
    p_amount: parsed.amount,
    p_currency: currencyFrom(body.currency) ?? parsed.currency ?? 'AED',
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

// What the shortcut sent as currency, if it's an ISO code or a symbol we know.
function currencyFrom(raw: unknown): string | null {
  const t = text(raw, 20)
  if (!t) return null
  if (/^[A-Za-z]{3}$/.test(t)) return t.toUpperCase()
  return parseAmount(`${t} 1`)?.currency ?? UNKNOWN_CURRENCY
}

// Early refusals never reach the database, so log why (never the key or the
// amount) to make a silent shortcut debuggable from the runtime logs.
function reject(status: number, result: string, request: Request, detail?: string) {
  console.warn('autolog rejected', result, request.headers.get('content-type') ?? 'no content-type', detail ?? '')
  return reply(status, result)
}

function reply(status: number, result: string) {
  return Response.json({ result }, { status, headers: { 'cache-control': 'no-store' } })
}

// JSON, or a form body if the shortcut was set up to send one. Shortcuts'
// "Form" body is multipart/form-data, which isn't URL-encoded text.
async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get('content-length') ?? 0) > 4000) return null
  const type = request.headers.get('content-type') ?? ''
  if (type.includes('multipart/form-data')) {
    const form = await request.formData().catch(() => null)
    if (!form?.has('amount')) return null
    return Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string'))
  }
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

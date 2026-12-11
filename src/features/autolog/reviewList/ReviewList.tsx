'use client'

import { useState } from 'react'
import { Check } from '@phosphor-icons/react'
import { CURRENCY } from '@/lib/constants'
import { useAutologInbox, useDismissInboxItem, useGroupCategories, useReviewInboxItem, useUndoInboxItem, type InboxItem } from '../queries'
import { BackButton, card } from '../autologUi/AutologUi'

type Done = { item: InboxItem; text: string }

export const money = (n: number) => n.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const when = (iso: string) => new Date(iso).toLocaleString('en-AE', {
  weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dubai',
})

// Apple Pay payments from shops without a rule. They don't count toward the
// budget until logged here.
export default function ReviewList() {
  const { data: inbox } = useAutologInbox()
  const [done, setDone] = useState<Done[]>([])
  const undo = useUndoInboxItem()
  const doneIds = new Set(done.map(d => d.item.id))
  const pending = inbox?.filter(i => !doneIds.has(i.id))

  return (
    <div className="flex flex-col min-h-screen px-5 pt-12 pb-28 gap-4" style={{ background: 'var(--background)' }}>
      <div className="flex items-center gap-3">
        <BackButton href="/dashboard" />
        <h1 className="text-title font-extrabold tracking-tight" style={{ color: 'var(--ink)' }}>To review</h1>
      </div>
      <p className="text-body font-medium leading-relaxed" style={{ color: 'var(--ink-2)' }}>
        These came in from Apple Pay at shops Huddle hasn&apos;t seen before. They don&apos;t count toward your budget until you log them.
      </p>

      {pending?.map(item => (
        <ReviewCard key={item.id} item={item} onDone={text => setDone(d => [{ item, text }, ...d])} />
      ))}

      {done.map(({ item, text }) => (
        <div key={item.id} role="status" className="flex items-center gap-3 rounded-[18px] py-2 pl-4 pr-2" style={card}>
          <span className="w-7 h-7 shrink-0 rounded-full flex items-center justify-center" style={{ background: 'var(--income-soft)', color: 'var(--income-text)' }}>
            <Check size={14} weight="bold" />
          </span>
          <span className="flex-1 text-body font-semibold" style={{ color: 'var(--ink)' }}>{text}</span>
          <button
            type="button"
            disabled={undo.isPending}
            onClick={() => undo.mutate(item.id, { onSuccess: () => setDone(d => d.filter(x => x.item.id !== item.id)) })}
            className="h-11 px-3 text-body font-extrabold disabled:opacity-50"
            style={{ color: 'var(--primary-text)' }}
          >
            Undo
          </button>
        </div>
      ))}

      {inbox && pending?.length === 0 && (
        <div className="text-center py-6">
          <div className="text-section font-extrabold" style={{ color: 'var(--ink)' }}>All caught up</div>
          <div className="text-body font-medium mt-1" style={{ color: 'var(--ink-2)' }}>Next time you pay at these shops, Huddle files them for you.</div>
        </div>
      )}
      {undo.error && <ErrorNote message={undo.error.message} />}
    </div>
  )
}

function ReviewCard({ item, onDone }: { item: InboxItem; onDone: (text: string) => void }) {
  const { data: categories } = useGroupCategories(item.group_id)
  const review = useReviewInboxItem()
  const dismiss = useDismissInboxItem()
  const [picked, setPicked] = useState<string | null>(null)
  const [remember, setRemember] = useState(true)
  const [localAmount, setLocalAmount] = useState('')
  const busy = review.isPending || dismiss.isPending
  const pickedName = categories?.find(c => c.id === picked)?.name
  const foreign = item.currency !== CURRENCY
  // Expenses are in AED, so a foreign payment needs what it came to on the statement.
  const aed = foreign ? Number(localAmount.replace(',', '.')) : item.amount
  const amountOk = Number.isFinite(aed) && aed > 0

  return (
    <article className="rounded-[22px] p-4 flex flex-col gap-3.5" style={card} aria-labelledby={`shop-${item.id}`}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="w-10 h-10 shrink-0 rounded-[12px] flex items-center justify-center text-row font-extrabold" style={{ background: 'var(--subtle)', color: 'var(--ink)' }}>
          {item.merchant.charAt(0).toUpperCase()}
        </span>
        <div className="flex-1 min-w-0">
          <h2 id={`shop-${item.id}`} className="text-row font-extrabold truncate" style={{ color: 'var(--ink)' }}>{item.merchant}</h2>
          <div className="text-meta font-semibold truncate" style={{ color: 'var(--muted)' }}>{[item.card, when(item.paid_at)].filter(Boolean).join(' · ')}</div>
        </div>
        <span className="text-row font-extrabold tabular-nums" style={{ color: 'var(--ink)' }}>{item.currency} {money(item.amount)}</span>
      </div>

      {foreign && (
        <label className="flex flex-col gap-1.5 rounded-[12px] px-3 py-2.5 text-meta font-semibold" style={{ background: 'var(--warning-soft)', color: 'var(--warning)' }}>
          Paid in {item.currency === 'XXX' ? 'another currency' : item.currency}. What did it come to in {CURRENCY}?
          <input
            inputMode="decimal"
            value={localAmount}
            onChange={e => setLocalAmount(e.target.value)}
            placeholder={`${CURRENCY} amount`}
            className="h-11 rounded-[10px] px-3 text-body font-semibold"
            style={{ background: 'var(--card)', color: 'var(--ink)', border: '1px solid var(--line)' }}
          />
        </label>
      )}

      <div role="radiogroup" aria-label={`Category for ${item.merchant}`}>
        <div className="text-meta font-bold mb-2" style={{ color: 'var(--ink-2)' }}>Which category is this?</div>
        <div className="flex flex-wrap gap-2">
          {categories?.map(c => {
            const on = picked === c.id
            return (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setPicked(c.id)}
                className="min-h-[38px] px-3.5 rounded-full text-body"
                style={on
                  ? { background: 'var(--inverse)', color: 'var(--on-inverse)', border: '1px solid var(--inverse)', fontWeight: 800 }
                  : { background: 'var(--card)', color: 'var(--ink)', border: '1px solid var(--line)', fontWeight: 700 }}
              >
                {c.name}
              </button>
            )
          })}
        </div>
      </div>

      <label className="flex items-center gap-2.5 min-h-11 pt-2.5 text-body font-semibold cursor-pointer" style={{ borderTop: '1px solid var(--hairline)', color: 'var(--ink)' }}>
        <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} className="w-5 h-5" style={{ accentColor: 'var(--primary)' }} />
        Always file {item.merchant} this way
      </label>

      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => dismiss.mutate(item.id, { onSuccess: () => onDone(`${item.merchant} not logged`) })}
          className="flex-1 h-12 rounded-[14px] text-body font-extrabold disabled:opacity-50"
          style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }}
        >
          Don&apos;t log
        </button>
        <button
          type="button"
          disabled={!picked || !amountOk || busy}
          onClick={() => picked && amountOk && review.mutate(
            { id: item.id, categoryId: picked, remember, amount: foreign ? aed : undefined },
            { onSuccess: () => onDone(`Logged ${CURRENCY} ${money(aed)} at ${item.merchant} under ${pickedName}`) },
          )}
          className="flex-[2] h-12 rounded-[14px] text-body font-extrabold disabled:cursor-not-allowed"
          style={picked && amountOk ? { background: 'var(--primary)', color: '#fff' } : { background: 'var(--disabled)', color: 'var(--disabled-ink)' }}
        >
          {review.isPending ? 'Logging…' : !picked ? 'Pick a category' : amountOk ? 'Log it' : `Enter the ${CURRENCY} amount`}
        </button>
      </div>
      {(review.error ?? dismiss.error) && <ErrorNote message={(review.error ?? dismiss.error)!.message} />}
    </article>
  )
}

function ErrorNote({ message }: { message: string }) {
  return <p className="text-meta font-semibold rounded-xl px-3 py-2" style={{ color: 'var(--danger-text)', background: 'var(--danger-soft)' }}>{message}</p>
}

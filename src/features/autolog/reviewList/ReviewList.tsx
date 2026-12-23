'use client'

import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check } from '@phosphor-icons/react'
import { CURRENCY } from '@/lib/constants'
import { useAutologInbox, useDismissInboxItem, useGroupCategories, useMerchantRules, useReviewInboxItem, useUndoInboxItem, type InboxItem } from '../queries'
import { BackButton, card } from '../autologUi/AutologUi'

type Done = { item: InboxItem; text: string }

export const money = (n: number) => n.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const when = (iso: string) => new Date(iso).toLocaleString('en-AE', {
  weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dubai',
})

// How far a card has to be dragged to count as a swipe.
const SWIPE_PX = 96

// Apple Pay payments from shops without a rule. They don't count toward the
// budget until logged here. One card at a time: swipe right (or tap Log it) to
// log it, swipe left to come back to it later.
export default function ReviewList() {
  const { data: inbox } = useAutologInbox()
  const [done, setDone] = useState<Done[]>([])
  // Cards swiped away for later, in the order they were, to go after the rest.
  const [later, setLater] = useState<string[]>([])
  const undo = useUndoInboxItem()
  const doneIds = new Set(done.map(d => d.item.id))
  const rank = (i: InboxItem) => later.indexOf(i.id)
  const pending = inbox?.filter(i => !doneIds.has(i.id)).sort((a, b) => rank(a) - rank(b))
  const current = pending?.[0]
  const total = (pending?.length ?? 0) + done.length

  return (
    <div className="flex flex-col min-h-screen px-5 pt-12 pb-28 gap-4" style={{ background: 'var(--background)' }}>
      <div className="flex items-center gap-3">
        <BackButton href="/dashboard" />
        <h1 className="text-title font-extrabold tracking-tight" style={{ color: 'var(--ink)' }}>To review</h1>
      </div>
      <p className="text-body font-medium leading-relaxed" style={{ color: 'var(--ink-2)' }}>
        These came in from Apple Pay at shops Huddle hasn&apos;t seen before. They don&apos;t count toward your budget until you log them.
      </p>

      {current && pending && (
        <>
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {Array.from({ length: Math.min(total, 12) }, (_, i) => (
              <span key={i} className="flex-1 h-1 rounded-full" style={{ background: i < done.length ? 'var(--primary)' : i === done.length ? 'var(--primary-line)' : 'var(--track)' }} />
            ))}
          </div>
          <p className="-mt-1 text-meta font-semibold" role="status" style={{ color: 'var(--muted)' }}>
            {done.length + 1} of {total}{pending.length > 1 ? ` · ${pending.length - 1} more after this` : ''}
          </p>
          <div className="relative">
            {/* The cards still to come, peeking out underneath. */}
            {pending.length > 2 && <div aria-hidden="true" className="absolute inset-x-6 -bottom-4 top-6 rounded-[22px]" style={{ ...card, opacity: .45 }} />}
            {pending.length > 1 && <div aria-hidden="true" className="absolute inset-x-3 -bottom-2 top-3 rounded-[22px]" style={{ ...card, opacity: .75 }} />}
            <ReviewCard
              key={current.id}
              item={current}
              hasMore={pending.length > 1}
              onLater={() => setLater(l => [...l.filter(id => id !== current.id), current.id])}
              onDone={text => setDone(d => [{ item: current, text }, ...d])}
            />
          </div>
        </>
      )}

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

function ReviewCard({ item, hasMore, onDone, onLater }: { item: InboxItem; hasMore: boolean; onDone: (text: string) => void; onLater: () => void }) {
  const { data: categories } = useGroupCategories(item.group_id)
  const { data: rules } = useMerchantRules(item.group_id)
  const review = useReviewInboxItem()
  const dismiss = useDismissInboxItem()
  // A shop that already has a rule (in "ask first" mode) starts on its category.
  const ruled = rules?.find(r => r.merchant.toLowerCase() === item.merchant.toLowerCase())?.category_id ?? null
  const [chosen, setPicked] = useState<string | null>(null)
  const picked = chosen ?? ruled
  const [remember, setRemember] = useState(true)
  const [localAmount, setLocalAmount] = useState('')
  const busy = review.isPending || dismiss.isPending
  const pickedName = categories?.find(c => c.id === picked)?.name
  const foreign = item.currency !== CURRENCY
  // Expenses are in AED, so a foreign payment needs what it came to on the statement.
  const aed = foreign ? Number(localAmount.replace(',', '.')) : item.amount
  const amountOk = Number.isFinite(aed) && aed > 0
  const canLog = !!picked && amountOk && !busy

  function log() {
    if (!picked || !amountOk || busy) return
    review.mutate(
      { id: item.id, categoryId: picked, remember, amount: foreign ? aed : undefined },
      { onSuccess: () => onDone(`Logged ${CURRENCY} ${money(aed)} at ${item.merchant} under ${pickedName}`) },
    )
  }

  // Dragging the card sideways. Starts only on the card itself, so its buttons,
  // chips and fields still take taps; up and down still scroll the page.
  const [dx, setDx] = useState(0)
  const [hint, setHint] = useState('')
  const [dragging, setDragging] = useState(false)
  const drag = useRef<{ x: number; id: number } | null>(null)
  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button, input, label, a')) return
    drag.current = { x: e.clientX, id: e.pointerId }
    setDragging(true)
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (drag.current?.id === e.pointerId) setDx(e.clientX - drag.current.x)
  }
  const onPointerUp = () => {
    if (!drag.current) return
    drag.current = null
    setDragging(false)
    if (dx > SWIPE_PX) {
      if (canLog) log()
      else setHint(!picked ? 'Pick a category, then swipe right to log it' : `Enter the ${CURRENCY} amount first`)
    } else if (dx < -SWIPE_PX && hasMore) {
      onLater()
    }
    setDx(0)
  }

  return (
    <article
      className="relative rounded-[22px] p-4 flex flex-col gap-3.5 select-none"
      style={{
        ...card,
        touchAction: 'pan-y',
        transform: dx ? `translateX(${dx}px) rotate(${dx / 24}deg)` : undefined,
        transition: dragging ? 'none' : 'transform .2s ease-out',
        boxShadow: '0 18px 40px -26px rgba(32,36,46,.4)',
      }}
      aria-labelledby={`shop-${item.id}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { drag.current = null; setDragging(false); setDx(0) }}
    >
      {dx > 24 && (
        <span aria-hidden="true" className="absolute top-3 left-3 rounded-full px-2.5 py-1 text-meta font-extrabold" style={{ background: canLog ? 'var(--income)' : 'var(--disabled)', color: canLog ? '#fff' : 'var(--disabled-ink)' }}>
          {canLog ? 'Log it' : 'Pick a category'}
        </span>
      )}
      {dx < -24 && hasMore && (
        <span aria-hidden="true" className="absolute top-3 right-3 rounded-full px-2.5 py-1 text-meta font-extrabold" style={{ background: 'var(--inverse)', color: 'var(--on-inverse)' }}>
          Later
        </span>
      )}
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
                onClick={() => { setPicked(c.id); setHint('') }}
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

      {hint && <p role="status" className="text-meta font-semibold" style={{ color: 'var(--warning)' }}>{hint}</p>}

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
          disabled={!canLog}
          onClick={log}
          className="flex-[2] h-12 rounded-[14px] text-body font-extrabold disabled:cursor-not-allowed"
          style={picked && amountOk ? { background: 'var(--primary)', color: '#fff' } : { background: 'var(--disabled)', color: 'var(--disabled-ink)' }}
        >
          {review.isPending ? 'Logging…' : !picked ? 'Pick a category' : amountOk ? 'Log it' : `Enter the ${CURRENCY} amount`}
        </button>
      </div>
      {hasMore && (
        <button type="button" onClick={onLater} disabled={busy} className="flex items-center justify-center gap-1.5 min-h-11 -mt-1 text-body font-bold disabled:opacity-50" style={{ color: 'var(--primary-text)' }}>
          Do this one later
        </button>
      )}
      <p aria-hidden="true" className="flex items-center justify-between -mt-1 text-label font-bold" style={{ color: 'var(--muted)' }}>
        <span className="flex items-center gap-1">{hasMore && <><ArrowLeft size={12} weight="bold" />Swipe for later</>}</span>
        <span className="flex items-center gap-1">Swipe to log<ArrowRight size={12} weight="bold" /></span>
      </p>
      {(review.error ?? dismiss.error) && <ErrorNote message={(review.error ?? dismiss.error)!.message} />}
    </article>
  )
}

function ErrorNote({ message }: { message: string }) {
  return <p className="text-meta font-semibold rounded-xl px-3 py-2" style={{ color: 'var(--danger-text)', background: 'var(--danger-soft)' }}>{message}</p>
}

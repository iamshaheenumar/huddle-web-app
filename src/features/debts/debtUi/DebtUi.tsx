'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Bank, CalendarBlank, CaretLeft, Coins, CreditCard, HandHeart } from '@phosphor-icons/react'
import { useFeatures } from '@/features/common/queries'
import { todayDate, yesterdayDate } from '@/features/dashboard/dates'
import { FEATURES } from '@/lib/features'
import { CURRENCY } from '@/lib/constants'
import { cleanAmount, groupAmount } from '@/lib/amount'
import { fmt } from '@/lib/format'
import { fmtGrams, fmtRate, GOLD_KARATS, perGram, priceAge, type GoldKarat, type GoldPrice } from '@/lib/gold'
import type { Payer } from '@/features/expenseAdd/queries'
import type { DebtType } from '@/types'

const LOOK: Record<DebtType, { Icon: typeof Bank; color: string; bg: string }> = {
  loan: { Icon: Bank, color: '#1FA0A6', bg: '#E0F3F4' },
  credit_card: { Icon: CreditCard, color: '#E5683E', bg: '#FBE8E1' },
  personal: { Icon: HandHeart, color: '#8A5CF0', bg: '#EFE9FD' },
  other: { Icon: Coins, color: '#5B6B8C', bg: '#E9ECF2' },
}

// A debt's tile; greyed once it's paid off.
export function DebtIcon({ type, muted, size = 36, iconSize = 18, radius = 11 }: { type: DebtType; muted?: boolean; size?: number; iconSize?: number; radius?: number }) {
  const { Icon, color, bg } = LOOK[type] ?? LOOK.other
  return (
    <div className="flex items-center justify-center flex-shrink-0" style={{ width: size, height: size, borderRadius: radius, background: muted ? 'var(--subtle)' : bg, color: muted ? 'var(--muted)' : color }}>
      <Icon size={iconSize} weight="fill" aria-hidden="true" />
    </div>
  )
}

// Debt screens are for users with the debts flag.
export function DebtsGate({ children }: { children: React.ReactNode }) {
  const { data: features } = useFeatures()
  if (features === undefined) return <div className="min-h-screen" style={{ background: 'var(--background)' }} />
  if (!features.includes(FEATURES.debts)) {
    return (
      <div className="flex flex-col min-h-screen px-5 pt-12 gap-6" style={{ background: 'var(--background)' }}>
        <Link href="/profile" aria-label="Back" className="w-11 h-11 rounded-[14px] flex items-center justify-center" style={iconButton}>
          <CaretLeft size={17} weight="bold" />
        </Link>
        <p className="text-body font-medium" style={{ color: 'var(--muted)' }}>This isn&apos;t available on your account yet.</p>
      </div>
    )
  }
  return <>{children}</>
}

export const iconButton: React.CSSProperties = { background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }

// Back to wherever the user came from, or to `fallback` when the screen was opened directly.
export function BackButton({ fallback }: { fallback: string }) {
  const router = useRouter()
  return (
    <button
      type="button"
      aria-label="Back"
      onClick={() => (window.history.length > 1 ? router.back() : router.push(fallback))}
      className="w-11 h-11 shrink-0 rounded-[14px] flex items-center justify-center"
      style={iconButton}
    >
      <CaretLeft size={17} weight="bold" />
    </button>
  )
}

// Title and subtitle between a header's two buttons.
export function HeaderTitle({ title, subtitle }: { title: string; subtitle?: string | null }) {
  return (
    <div className="flex flex-col items-center min-w-0 px-2">
      <h1 className="text-section font-extrabold truncate max-w-full" style={{ color: 'var(--ink)' }}>{title}</h1>
      {subtitle && <span className="text-meta font-medium truncate max-w-full" style={{ color: 'var(--muted)' }}>{subtitle}</span>}
    </div>
  )
}

// The large amount field, as on the add-expense form. `value` is the raw number
// string. `grams` shows it as grams of gold instead of AED.
export function AmountInput({ id, label, value, onChange, autoFocus, grams }: { id: string; label: string; value: string; onChange: (raw: string) => void; autoFocus?: boolean; grams?: boolean }) {
  const shown = groupAmount(value)
  return (
    <div className="text-center">
      <label htmlFor={id} className="text-meta font-medium" style={{ color: 'var(--muted)' }}>{label}</label>
      <div className="flex items-baseline justify-center gap-2 mt-1.5">
        {!grams && <span className="text-title font-bold shrink-0" style={{ color: 'var(--muted)' }}>{CURRENCY}</span>}
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder="0"
          value={shown}
          onChange={e => onChange(cleanAmount(e.target.value))}
          className="text-display font-extrabold tracking-tight leading-none tabular-nums bg-transparent outline-none min-w-0"
          // Sized to the digits so the currency stays beside the number.
          style={{ color: 'var(--ink)', width: `${Math.max(1, shown.length) + 0.5}ch`, maxWidth: '100%' }}
        />
        {grams && <span className="text-title font-bold shrink-0" style={{ color: 'var(--muted)' }}>g</span>}
      </div>
    </div>
  )
}

export function FieldLabel({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return <label htmlFor={htmlFor} className="block text-body font-bold mb-2" style={{ color: 'var(--ink-2)' }}>{children}</label>
}

const chipOn: React.CSSProperties = { background: 'var(--inverse)', color: 'var(--on-inverse)', fontWeight: 700 }
const chipOff: React.CSSProperties = { background: 'var(--card)', color: 'var(--ink)', border: '1px solid var(--line)', fontWeight: 600 }

// Quick amounts under an amount field, e.g. "Pay off: 8,000".
export function AmountChip({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="min-h-10 rounded-full px-4 text-meta" style={chipOff}>
      {label}
    </button>
  )
}

export function PayerChips({ members, currentUserId, value, onChange, label }: { members: Payer[]; currentUserId: string; value: string; onChange: (id: string) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-2 flex-wrap">
      {members.map(m => {
        const selected = value === m.id
        return (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(m.id)}
            className="flex items-center gap-2 rounded-full min-h-11 pl-1 pr-3.5 text-body transition-colors"
            style={selected ? { background: 'var(--primary)', color: '#fff', fontWeight: 700 } : { background: 'var(--card)', color: 'var(--ink)', border: '1px solid var(--line)', fontWeight: 600 }}
          >
            <span className="rounded-full flex items-center justify-center font-extrabold flex-shrink-0 text-meta" style={{ width: 32, height: 32, background: selected ? 'rgba(255,255,255,.22)' : m.avatar_color, color: '#fff' }}>
              {m.display_name.charAt(0).toUpperCase()}
            </span>
            {m.id === currentUserId ? 'You' : m.display_name.split(' ')[0]}
          </button>
        )
      })}
    </div>
  )
}

// Today, Yesterday, or any date from the native picker.
export function DateChips({ value, onChange, label }: { value: string; onChange: (date: string) => void; label: string }) {
  const today = todayDate()
  const yesterday = yesterdayDate()
  const picked = value !== today && value !== yesterday
  const pickedLabel = new Date(`${value}T00:00:00Z`).toLocaleDateString('en-AE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-2 flex-wrap">
      {[{ value: today, label: 'Today' }, { value: yesterday, label: 'Yesterday' }].map(c => (
        <button key={c.label} type="button" role="radio" aria-checked={value === c.value} onClick={() => onChange(c.value)} className="min-h-10 rounded-full px-4 text-meta transition-colors" style={value === c.value ? chipOn : chipOff}>
          {c.label}
        </button>
      ))}
      {/* The native picker sits invisibly over the chip so it opens on tap. */}
      <label className="relative flex items-center gap-1.5 min-h-10 rounded-full px-4 text-meta cursor-pointer focus-within:outline-2 focus-within:outline-offset-2" style={{ ...(picked ? chipOn : chipOff), outlineColor: 'var(--focus-ring)' }}>
        <CalendarBlank size={15} weight="bold" />
        {picked ? pickedLabel : 'Pick date…'}
        <input type="date" aria-label="Pick a date" value={value} max={today} onChange={e => e.target.value && onChange(e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer text-input" />
      </label>
    </div>
  )
}

const fieldBox: React.CSSProperties = { background: 'var(--card)', border: '1px solid var(--hairline)', color: 'var(--ink)' }

// A smaller amount field: "AED 2,150", or "50 g" with `grams`. `value` is the raw number string.
export function MoneyField({ id, value, onChange, placeholder, grams }: { id: string; value: string; onChange: (raw: string) => void; placeholder?: string; grams?: boolean }) {
  return (
    <div className="flex items-center gap-2 rounded-[15px] px-4 py-3.5" style={fieldBox}>
      {!grams && <span className="text-input font-bold" style={{ color: 'var(--muted)' }}>{CURRENCY}</span>}
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder ?? '0'}
        value={groupAmount(value)}
        onChange={e => onChange(cleanAmount(e.target.value))}
        className="flex-1 min-w-0 text-input font-semibold tabular-nums bg-transparent outline-none"
        style={{ color: 'var(--ink)' }}
      />
      {grams && <span className="text-input font-bold" style={{ color: 'var(--muted)' }}>g</span>}
    </div>
  )
}

// The karat of a gold debt: 24, 22, 21 or 18.
export function KaratChips({ value, onChange }: { value: number; onChange: (karat: GoldKarat) => void }) {
  return (
    <div role="radiogroup" aria-label="Karat" className="grid grid-cols-4 gap-2">
      {GOLD_KARATS.map(k => (
        <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)} className="min-h-11 rounded-[13px] text-body transition-colors" style={value === k ? chipOn : chipOff}>
          {k}K
        </button>
      ))}
    </div>
  )
}

// A debt's amount in its own unit: "AED 8,000" or "32.5 g".
export function debtAmount(unit: 'aed' | 'gold', n: number) {
  return unit === 'gold' ? fmtGrams(n) : `${CURRENCY} ${fmt(n)}`
}

// A gold debt's price line: "22K gold · AED 480.50 a gram · updated 2h ago".
export function GoldPriceLine({ karat, price }: { karat: number; price: GoldPrice | null | undefined }) {
  if (price === undefined) return <>{karat}K gold · getting today’s price…</>
  if (price === null) return <>{karat}K gold · price unavailable right now</>
  return <>{karat}K gold · {CURRENCY} {fmtRate(perGram(price, karat))} a gram · updated {priceAge(price.pricedAt)}</>
}

// A whole number, e.g. EMIs left.
export function CountField({ id, value, onChange, suffix }: { id: string; value: string; onChange: (raw: string) => void; suffix?: string }) {
  return (
    <div className="flex items-center gap-2 rounded-[15px] px-4 py-3.5" style={fieldBox}>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="0"
        value={value}
        onChange={e => onChange(e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 4))}
        className="flex-1 min-w-0 text-input font-semibold tabular-nums bg-transparent outline-none"
        style={{ color: 'var(--ink)' }}
      />
      {suffix && <span className="text-input font-semibold" style={{ color: 'var(--muted)' }}>{suffix}</span>}
    </div>
  )
}

// A date from today on, e.g. the next EMI. The native picker sits invisibly over the field.
export function DateField({ id, value, onChange, min }: { id: string; value: string; onChange: (date: string) => void; min?: string }) {
  const label = new Date(`${value}T00:00:00Z`).toLocaleDateString('en-AE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  return (
    <label className="relative flex items-center gap-3 rounded-[15px] px-4 py-3.5 cursor-pointer focus-within:outline-2 focus-within:outline-offset-2" style={{ ...fieldBox, outlineColor: 'var(--focus-ring)' }}>
      <CalendarBlank size={18} style={{ color: 'var(--muted)' }} />
      <span className="flex-1 text-input font-semibold">{label}</span>
      <input id={id} type="date" value={value} min={min} onChange={e => e.target.value && onChange(e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer text-input" />
    </label>
  )
}

export function ErrorText({ children }: { children: React.ReactNode }) {
  return <p className="text-meta font-semibold rounded-xl px-3 py-2" style={{ color: 'var(--danger-text)', background: 'var(--danger-soft)' }}>{children}</p>
}

// The sheet or form's main action: blue when ready, grey with the reason when not.
export function PrimaryButton({ ready, onClick, children, icon }: { ready: boolean; onClick: () => void; children: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!ready}
      className="w-full flex items-center justify-center gap-2.5 rounded-[17px] py-4 text-row font-extrabold transition-colors disabled:cursor-not-allowed"
      style={ready ? { background: 'var(--primary)', color: '#fff', boxShadow: '0 14px 24px -10px rgba(59,111,246,.7)' } : { background: 'var(--disabled)', color: 'var(--disabled-ink)' }}
    >
      {ready && icon}
      <span className="truncate">{children}</span>
    </button>
  )
}

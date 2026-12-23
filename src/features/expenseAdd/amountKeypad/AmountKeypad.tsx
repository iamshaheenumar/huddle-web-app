'use client'

import { Backspace } from '@phosphor-icons/react'
import { cleanAmount } from '@/lib/amount'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const
// Up to 9,999,999.99: the most any field takes.
const MAX_WHOLE_DIGITS = 7

// What a key press does to the typed amount (a plain number string).
export function pressKey(raw: string, key: string): string {
  if (key === 'back') return raw.slice(0, -1)
  const next = cleanAmount(raw + key)
  return next.split('.')[0].length > MAX_WHOLE_DIGITS ? raw : next
}

// Huddle's own number pad, so the iPhone keyboard never covers the form.
export default function AmountKeypad({ value, onChange, onDone }: { value: string; onChange: (v: string) => void; onDone: () => void }) {
  return (
    <div role="group" aria-label="Amount keypad" className="mb-2.5">
      <div className="grid grid-cols-3 gap-2">
        {KEYS.map(k => (
          <button
            key={k}
            type="button"
            onClick={() => onChange(pressKey(value, k))}
            aria-label={k === 'back' ? 'Delete last digit' : k === '.' ? 'Decimal point' : k}
            className="h-12 rounded-[14px] flex items-center justify-center text-title font-bold tabular-nums active:scale-[.97] transition-transform"
            style={{ background: k === 'back' ? 'var(--subtle)' : 'var(--card)', color: 'var(--ink)', boxShadow: 'inset 0 0 0 1px var(--hairline)' }}
          >
            {k === 'back' ? <Backspace size={22} weight="bold" aria-hidden="true" /> : k}
          </button>
        ))}
      </div>
      <button type="button" onClick={onDone} className="w-full mt-2 min-h-11 text-body font-bold" style={{ color: 'var(--primary-text)' }}>
        Done
      </button>
    </div>
  )
}

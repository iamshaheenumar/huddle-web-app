'use client'

import { useState } from 'react'
import { Bank, CaretRight, X } from '@phosphor-icons/react'
import BottomSheet from '@/features/common/BottomSheet'
import { CURRENCY } from '@/lib/constants'
import { fmt } from '@/lib/format'
import { DebtIcon } from '../debtUi/DebtUi'
import type { DebtView } from '../queries'

// Add expense: marks the expense as a payment towards one of the group's debts.
export function TowardsDebtRow({ debts, value, onChange }: { debts: DebtView[]; value: DebtView | undefined; onChange: (debt: DebtView | null) => void }) {
  const [picking, setPicking] = useState(false)

  return (
    <>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setPicking(true)}
          className="flex-1 min-w-0 flex items-center gap-3 rounded-[15px] px-3.5 py-3 text-left"
          style={value
            ? { background: 'var(--primary-soft)', boxShadow: 'inset 0 0 0 1.5px var(--primary-line)' }
            : { background: 'var(--card)', border: '1px solid var(--hairline)' }}
        >
          {value
            ? <DebtIcon type={value.type} size={34} iconSize={17} radius={10} />
            : <span className="flex items-center justify-center rounded-[10px] shrink-0" style={{ width: 34, height: 34, background: 'var(--subtle)', color: 'var(--ink-2)' }}><Bank size={17} weight="fill" /></span>}
          <span className="flex-1 min-w-0">
            <span className="block text-body font-bold truncate" style={{ color: 'var(--ink)' }}>{value ? `Towards ${value.name}` : 'Towards a debt'}</span>
            <span className="block text-label font-semibold truncate" style={{ color: 'var(--muted)' }}>
              {value ? `${CURRENCY} ${fmt(value.balance.left)} left to pay` : 'Optional: a loan or card payment'}
            </span>
          </span>
          {!value && <CaretRight size={14} weight="bold" style={{ color: 'var(--icon-subtle)' }} aria-hidden="true" />}
        </button>
        {value && (
          <button type="button" onClick={() => onChange(null)} aria-label={`Not towards ${value.name}`} className="w-11 h-11 shrink-0 rounded-[14px] flex items-center justify-center" style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink-2)' }}>
            <X size={16} weight="bold" />
          </button>
        )}
      </div>

      <BottomSheet open={picking} onClose={() => setPicking(false)} labelledBy="towards-debt-title">
        <div className="pt-4">
          <h2 id="towards-debt-title" className="text-section font-extrabold" style={{ color: 'var(--ink)' }}>Towards a debt</h2>
          <p className="text-meta font-medium" style={{ color: 'var(--muted)' }}>The payment lowers what’s left and still counts as spending.</p>
        </div>
        <div role="radiogroup" aria-label="Debt" className="pt-4 pb-2 flex flex-col gap-2">
          {debts.map(d => {
            const selected = d.id === value?.id
            return (
              <button
                key={d.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => { onChange(d); setPicking(false) }}
                className="flex items-center gap-3 rounded-[16px] px-3.5 py-3 text-left"
                style={selected
                  ? { background: 'var(--primary-soft)', boxShadow: 'inset 0 0 0 2px var(--primary)' }
                  : { background: 'var(--card)', boxShadow: 'inset 0 0 0 1px var(--hairline)' }}
              >
                <DebtIcon type={d.type} size={34} iconSize={17} radius={10} />
                <span className="flex-1 min-w-0 text-body font-bold truncate" style={{ color: 'var(--ink)' }}>{d.name}</span>
                <span className="text-meta font-bold tabular-nums" style={{ color: 'var(--muted)' }}>{fmt(d.balance.left)} left</span>
              </button>
            )
          })}
        </div>
      </BottomSheet>
    </>
  )
}

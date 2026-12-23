'use client'

import { CaretDown, Lightning } from '@phosphor-icons/react'
import { useAppContext, useCategories, useGroupMembers } from '@/features/common/queries'
import { isFiltered, NO_FILTER, type TxnFilter } from '../derive'

const chip = (on: boolean): React.CSSProperties => on
  ? { background: 'var(--inverse)', color: 'var(--on-inverse)', border: '1px solid var(--inverse)' }
  : { background: 'var(--card)', color: 'var(--ink)', border: '1px solid var(--line)' }

// Who paid, which category, and Apple Pay only. Each narrows the list below.
export default function TxnFilters({ value, onChange }: { value: TxnFilter; onChange: (f: TxnFilter) => void }) {
  const { user } = useAppContext()
  const { data: members } = useGroupMembers()
  const { data: categories } = useCategories()
  if (!members || !categories) return null
  const ordered = [...members].sort((a, b) => Number(b.user_id === user?.id) - Number(a.user_id === user?.id))
  const category = categories.find(c => c.id === value.categoryId)

  return (
    <div role="group" aria-label="Filters" className="flex gap-2 px-5 mt-3 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
      {members.length > 1 && ordered.map(m => {
        const on = value.payerId === m.user_id
        const name = m.user_id === user?.id ? 'You' : (m.profiles?.display_name ?? 'Member').split(' ')[0]
        return (
          <button
            key={m.user_id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange({ ...value, payerId: on ? null : m.user_id })}
            className="shrink-0 min-h-11 rounded-full px-3.5 text-meta font-bold whitespace-nowrap"
            style={chip(on)}
          >
            {name}
          </button>
        )
      })}
      {/* The native picker sits invisibly over the chip so it opens on tap. */}
      <label className="relative shrink-0 flex items-center gap-1 min-h-11 rounded-full px-3.5 text-meta font-bold whitespace-nowrap focus-within:outline-2 focus-within:outline-offset-2" style={{ ...chip(!!category), outlineColor: 'var(--focus-ring)' }}>
        {category?.name ?? 'All categories'}
        <CaretDown size={12} weight="bold" aria-hidden="true" />
        <select
          aria-label="Category"
          value={value.categoryId ?? ''}
          onChange={e => onChange({ ...value, categoryId: e.target.value || null })}
          className="absolute inset-0 opacity-0 cursor-pointer text-input"
        >
          <option value="">All categories</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <button
        type="button"
        aria-pressed={value.applePay}
        onClick={() => onChange({ ...value, applePay: !value.applePay })}
        className="shrink-0 flex items-center gap-1 min-h-11 rounded-full px-3.5 text-meta font-bold whitespace-nowrap"
        style={chip(value.applePay)}
      >
        <Lightning size={12} weight="fill" aria-hidden="true" />
        Apple Pay
      </button>
      {isFiltered(value) && (
        <button type="button" onClick={() => onChange(NO_FILTER)} className="shrink-0 min-h-11 px-2 text-meta font-bold whitespace-nowrap" style={{ color: 'var(--primary-text)' }}>
          Clear
        </button>
      )}
    </div>
  )
}

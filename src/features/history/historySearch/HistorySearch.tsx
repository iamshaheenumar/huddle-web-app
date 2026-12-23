'use client'

import { MagnifyingGlass, X } from '@phosphor-icons/react'

// Searches every month; the screen swaps its month view for the results while there's text.
export default function HistorySearch({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="mx-5 mt-4 flex items-center gap-2.5 rounded-[16px] pl-3.5 pr-1 min-h-12" style={{ background: 'var(--card)', border: '1px solid var(--line)' }}>
      <MagnifyingGlass size={18} weight="bold" style={{ color: 'var(--muted)' }} aria-hidden="true" />
      <input
        type="search"
        enterKeyHint="search"
        aria-label="Search transactions"
        placeholder="Search shops, notes, amounts"
        value={value}
        onChange={e => onChange(e.target.value)}
        className="flex-1 min-w-0 bg-transparent outline-none text-input font-semibold [&::-webkit-search-cancel-button]:hidden"
        style={{ color: 'var(--ink)' }}
      />
      {value && (
        <button type="button" onClick={() => onChange('')} aria-label="Clear search" className="w-11 h-11 flex items-center justify-center shrink-0" style={{ color: 'var(--ink-2)' }}>
          <X size={15} weight="bold" />
        </button>
      )}
    </div>
  )
}

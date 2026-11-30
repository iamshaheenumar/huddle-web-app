'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { CaretRight, Flag, Lightning, Wallet, X } from '@phosphor-icons/react'
import { useAppContext } from '@/features/common/queries'
import { useMonthTransactions } from '@/features/dashboard/queries'
import { isIncome } from '@/lib/transactions'
import { useIsAppAdmin } from '@/features/admin/queries'
import { isIPhone, useAutologConnection, useAutologEnabled, useAutologInbox } from '../queries'

const SETUP = '/automations/apple-pay'
const SETTINGS = '/automations/apple-pay/settings'
const NUDGE_KEY = 'autolog-nudge'
const TIP_KEY = 'autolog-add-tip-views'
const NUDGE_SNOOZE_MS = 30 * 24 * 60 * 60 * 1000
const NUDGE_MIN_MANUAL = 5
const TIP_MAX_VIEWS = 3

// Per-device conveniences; storage can be missing or blocked, and that's fine.
const CHANGED = 'autolog-storage'
function read(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}
function write(key: string, value: string, notify = true) {
  try { localStorage.setItem(key, value) } catch {}
  if (notify) window.dispatchEvent(new Event(CHANGED))
}
function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange)
  window.addEventListener(CHANGED, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(CHANGED, onChange)
  }
}
const SERVER = '__server__'
// A stored value as React state; SERVER on the server and first client render.
const useStored = (key: string) => useSyncExternalStore(subscribe, () => read(key), () => SERVER)

const noSubscribe = () => () => {}
// False on the server (it can't know the device), then the real answer.
export const useIsIPhone = () => useSyncExternalStore(noSubscribe, isIPhone, () => false)

// You tab: the permanent way in, plus the admin's link to feature flags.
export function ProfileAutomations() {
  const enabled = useAutologEnabled()
  const { data: connection } = useAutologConnection()
  const { data: isAdmin } = useIsAppAdmin()
  if (!enabled && !isAdmin) return null

  const status = !connection ? 'Off' : connection.paused ? 'Paused' : 'On'

  return (
    <section aria-labelledby="automations" className="mb-4 flex flex-col gap-2">
      <h2 id="automations" className="text-meta font-extrabold uppercase tracking-wider mt-2 mx-1" style={{ color: 'var(--ink-2)' }}>
        {enabled ? 'Automations' : 'Admin'}
      </h2>
      {enabled && (
        <Link href={connection ? SETTINGS : SETUP} className="flex items-center gap-3.5 rounded-[22px] py-3.5 pl-4 pr-3.5" style={{ background: 'var(--card)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}>
          <span className="w-11 h-11 shrink-0 rounded-[14px] flex items-center justify-center" style={{ background: 'var(--inverse)', color: 'var(--on-inverse)' }}>
            <Wallet size={22} />
          </span>
          <span className="flex-1 min-w-0">
            <span className="flex items-center gap-2">
              <span className="text-row font-extrabold">Auto-log Apple Pay</span>
              {!connection && <span className="text-label font-extrabold rounded-full px-2 py-0.5" style={{ background: 'var(--primary-soft)', color: 'var(--primary-text)' }}>New</span>}
            </span>
            <span className="block text-body font-medium mt-0.5" style={{ color: 'var(--ink-2)' }}>Add expenses the moment you pay, without typing.</span>
          </span>
          <span className="flex items-center gap-1 shrink-0 text-body font-bold" style={{ color: 'var(--muted)' }}>
            {status}
            <CaretRight size={16} weight="bold" style={{ color: 'var(--icon-subtle)' }} aria-hidden="true" />
          </span>
        </Link>
      )}
      {isAdmin && (
        <Link href="/admin/flags" className="flex items-center gap-3.5 rounded-[22px] py-3.5 pl-4 pr-3.5 text-row font-extrabold" style={{ background: 'var(--card)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}>
          <Flag size={20} aria-hidden="true" />
          <span className="flex-1">Feature flags</span>
          <CaretRight size={16} weight="bold" style={{ color: 'var(--icon-subtle)' }} aria-hidden="true" />
        </Link>
      )}
    </section>
  )
}

// Home: "N payments to review", for anyone with payments waiting.
export function ReviewBanner() {
  const { data: inbox } = useAutologInbox()
  const n = inbox?.length ?? 0
  if (!n) return null
  return (
    <Link href="/review" className="mx-5 mt-3 flex items-center gap-3 rounded-[18px] py-3.5 pl-4 pr-3.5" style={{ background: 'var(--warning-soft)', color: 'var(--ink)' }}>
      <span className="w-9 h-9 shrink-0 rounded-[12px] flex items-center justify-center" style={{ background: 'var(--card)', color: 'var(--warning)' }}>
        <Lightning size={18} weight="fill" />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-row font-extrabold">{n === 1 ? '1 payment to review' : `${n} payments to review`}</span>
        <span className="block text-meta font-semibold mt-0.5" style={{ color: 'var(--ink-2)' }}>New shops need a category. Not counted yet.</span>
      </span>
      <CaretRight size={16} weight="bold" style={{ color: 'var(--icon-subtle)' }} aria-hidden="true" />
    </Link>
  )
}

// Home: suggested once someone has typed in several expenses this month.
export function HomeNudge() {
  const enabled = useAutologEnabled()
  const iphone = useIsIPhone()
  const { user } = useAppContext()
  const { data: connection } = useAutologConnection()
  const month = useMonthTransactions()
  const stored = useStored(NUDGE_KEY)
  const [now] = useState(() => Date.now())
  const hidden = stored === SERVER || stored === 'never' || (!!stored && Number(stored) > now)

  const manual = month?.filter(e => !isIncome(e) && e.paid_by === user?.id && !e.recurring_id && e.source !== 'apple_pay').length ?? 0
  if (!enabled || !iphone || hidden || connection !== null || manual < NUDGE_MIN_MANUAL) return null

  const hide = (value: string) => write(NUDGE_KEY, value)

  return (
    <section aria-labelledby="autolog-nudge" className="relative mx-5 mt-3 rounded-[22px] p-4" style={{ background: 'var(--card)', border: '1px solid var(--primary-line)' }}>
      <button type="button" aria-label="Don't show this again" onClick={() => hide('never')} className="absolute top-1 right-1 w-11 h-11 flex items-center justify-center" style={{ color: 'var(--icon-subtle)' }}>
        <X size={16} weight="bold" />
      </button>
      <div className="flex gap-3 pr-7">
        <span className="w-10 h-10 shrink-0 rounded-[12px] flex items-center justify-center" style={{ background: 'var(--primary-soft)', color: 'var(--primary-text)' }}>
          <Lightning size={20} weight="fill" />
        </span>
        <div>
          <h2 id="autolog-nudge" className="text-row font-extrabold" style={{ color: 'var(--ink)' }}>{manual} expenses typed in this month</h2>
          <p className="text-body font-medium mt-0.5" style={{ color: 'var(--ink-2)' }}>Pay with Apple Pay? Huddle can add those for you the moment you pay.</p>
        </div>
      </div>
      <div className="flex gap-2 mt-3.5">
        <Link href={SETUP} className="flex-1 h-11 rounded-[14px] flex items-center justify-center text-body font-extrabold" style={{ background: 'var(--primary)', color: '#fff' }}>Show me how</Link>
        <button type="button" onClick={() => hide(String(Date.now() + NUDGE_SNOOZE_MS))} className="flex-1 h-11 rounded-[14px] text-body font-extrabold" style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }}>Not now</button>
      </div>
    </section>
  )
}

// Add expense: a one-line hint above the save button, the first few times.
export function AddExpenseTip() {
  const enabled = useAutologEnabled()
  const iphone = useIsIPhone()
  const { data: connection } = useAutologConnection()
  const stored = useStored(TIP_KEY)
  const eligible = enabled && iphone && connection === null && stored !== SERVER && Number(stored ?? 0) < TIP_MAX_VIEWS

  // Counts a view when the screen closes, so the tip doesn't vanish mid-visit.
  useEffect(() => {
    if (!eligible) return
    return () => write(TIP_KEY, String(Number(read(TIP_KEY) ?? 0) + 1), false)
  }, [eligible])

  if (!eligible) return null
  return (
    <div className="flex items-center gap-2.5 rounded-[16px] py-1 pr-1 pl-3.5 mb-2.5" style={{ background: 'var(--primary-soft)' }}>
      <Lightning size={18} weight="fill" className="shrink-0" style={{ color: 'var(--primary-text)' }} aria-hidden="true" />
      <Link href={SETUP} className="flex-1 min-h-11 flex items-center text-body font-semibold" style={{ color: 'var(--ink)' }}>
        <span>Paid with Apple Pay? <strong style={{ color: 'var(--primary-text)' }}>Let Huddle add it for you</strong></span>
      </Link>
      <button type="button" aria-label="Hide this tip" onClick={() => write(TIP_KEY, String(TIP_MAX_VIEWS))} className="w-11 h-11 shrink-0 flex items-center justify-center" style={{ color: 'var(--ink-2)' }}>
        <X size={14} weight="bold" />
      </button>
    </div>
  )
}

// Marks a transaction row that the auto-log created.
export function ApplePayTag() {
  return (
    <span className="inline-flex items-center gap-0.5 shrink-0 rounded-full px-1.5 py-px text-label font-bold" style={{ background: 'var(--subtle)', color: 'var(--ink-2)' }}>
      <Lightning size={10} weight="fill" aria-hidden="true" />
      Apple Pay
    </span>
  )
}

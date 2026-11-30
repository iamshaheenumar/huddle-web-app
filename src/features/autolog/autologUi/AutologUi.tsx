'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CaretLeft } from '@phosphor-icons/react'
import { useFeatures } from '@/features/common/queries'
import { FEATURES } from '@/lib/features'

export const card = { background: 'var(--card)', border: '1px solid var(--hairline)' }
export const primaryButton = 'w-full flex items-center justify-center gap-2.5 rounded-[17px] py-4 text-row font-extrabold'
export const primaryStyle = { background: 'var(--primary)', color: '#fff', boxShadow: '0 14px 24px -10px rgba(59,111,246,.7)' }
export const secondaryButton = 'w-full flex items-center justify-center gap-2 rounded-[17px] py-3.5 text-row font-extrabold'
export const secondaryStyle = { background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }

// Back goes to wherever the screen was opened from (You tab, Home, Add
// expense); `href` is used when there's no history, e.g. a fresh tab.
export function BackButton({ href }: { href: string }) {
  const router = useRouter()
  return (
    <Link
      href={href}
      aria-label="Back"
      onClick={e => {
        if (window.history.length > 1) {
          e.preventDefault()
          router.back()
        }
      }}
      className="w-11 h-11 shrink-0 rounded-[14px] flex items-center justify-center"
      style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }}
    >
      <CaretLeft size={17} weight="bold" />
    </Link>
  )
}

// Renders children only for users with the auto-log flag on.
export function AutologGate({ children }: { children: React.ReactNode }) {
  const { data: features } = useFeatures()
  if (features === undefined) return <div className="min-h-screen" style={{ background: 'var(--background)' }} />
  if (!features.includes(FEATURES.applePayAutolog)) {
    return (
      <div className="flex flex-col min-h-screen px-5 pt-12 gap-6" style={{ background: 'var(--background)' }}>
        <BackButton href="/profile" />
        <p className="text-body font-medium" style={{ color: 'var(--muted)' }}>This isn&apos;t available on your account yet.</p>
      </div>
    )
  }
  return <>{children}</>
}

export function NumberedSteps({ steps }: { steps: React.ReactNode[] }) {
  return (
    <ol className="rounded-[22px] px-4 py-1" style={card}>
      {steps.map((step, i) => (
        <li key={i} className="flex gap-3 py-3.5" style={{ borderBottom: i === steps.length - 1 ? 'none' : '1px solid var(--hairline)' }}>
          <span className="w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-meta font-extrabold" style={{ background: 'var(--inverse)', color: 'var(--on-inverse)' }}>{i + 1}</span>
          <div className="min-w-0 flex-1 text-body font-semibold leading-relaxed" style={{ color: 'var(--ink)' }}>{step}</div>
        </li>
      ))}
    </ol>
  )
}

// What to tap, as written in the Shortcuts app.
export function Chip({ children, tone = 'quiet' }: { children: React.ReactNode; tone?: 'quiet' | 'strong' }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 mt-2 mr-1.5 rounded-full px-2.5 py-1 text-meta font-extrabold"
      style={tone === 'strong' ? { background: 'var(--inverse)', color: 'var(--on-inverse)' } : { background: 'var(--subtle)', color: 'var(--ink)' }}
    >
      {children}
    </span>
  )
}

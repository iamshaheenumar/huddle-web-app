'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import {
  ArrowSquareOut, CaretDown, CaretLeft, Check, Clock, Copy, DeviceMobile, Info, Key, Lightning, ShieldCheck,
  ShoppingCart, UsersThree, Wallet, WarningCircle,
} from '@phosphor-icons/react'
import { APPLE_PAY_SHORTCUT_NAME, APPLE_PAY_SHORTCUT_URL } from '@/lib/constants'
import { useAppContext } from '@/features/common/queries'
import { isIPhone, useAutologConnection, useCreateAutologKey } from '../queries'
import {
  BackButton, Chip, NumberedSteps, card, primaryButton, primaryStyle, secondaryButton, secondaryStyle,
} from '../autologUi/AutologUi'

const noSubscribe = () => () => {}

type Step = 'intro' | 'shortcut' | 'automation' | 'test' | 'connected'
const NUMBERED: Partial<Record<Step, number>> = { shortcut: 1, automation: 2, test: 3 }

// The whole setup is one screen so the one-time key stays in memory: it is
// never put in the URL or the persisted query cache.
export default function SetupFlow() {
  const [step, setStep] = useState<Step>('intro')
  const [key, setKey] = useState<string | null>(null)
  const top = useRef<HTMLDivElement>(null)

  const go = (next: Step) => {
    setStep(next)
    window.scrollTo({ top: 0 })
    // Move focus to the new step's heading for screen readers.
    requestAnimationFrame(() => top.current?.querySelector('h1')?.focus())
  }

  const back = (): Step | null =>
    step === 'shortcut' ? 'intro' : step === 'automation' ? 'shortcut' : step === 'test' ? 'automation' : null
  const prev = back()

  return (
    <div ref={top} className="flex flex-col min-h-screen px-5 pt-12 pb-[calc(env(safe-area-inset-bottom)+20px)] gap-5" style={{ background: 'var(--background)' }}>
      <div className="flex items-center gap-3">
        {prev ? (
          <button type="button" aria-label="Back" onClick={() => go(prev)} className="w-11 h-11 shrink-0 rounded-[14px] flex items-center justify-center" style={secondaryStyle}>
            <CaretLeft size={17} weight="bold" />
          </button>
        ) : step === 'intro' ? (
          <BackButton href="/profile" />
        ) : null}
        {NUMBERED[step] && <Progress n={NUMBERED[step]!} />}
        {step === 'intro' && <span className="text-meta font-bold" style={{ color: 'var(--ink-2)' }}>Automations</span>}
      </div>

      {step === 'intro' && <Intro onStart={() => go('shortcut')} />}
      {step === 'shortcut' && <ShortcutStep keyValue={key} onKey={setKey} onNext={() => go('automation')} />}
      {step === 'automation' && <AutomationStep onNext={() => go('test')} />}
      {step === 'test' && <TestStep onNext={() => go('connected')} />}
      {step === 'connected' && <Connected />}
    </div>
  )
}

function Progress({ n }: { n: number }) {
  return (
    <div className="flex-1 flex flex-col gap-1.5">
      <span className="text-meta font-bold" style={{ color: 'var(--ink-2)' }}>Step {n} of 3</span>
      <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
        {[1, 2, 3].map(i => (
          <div key={i} className="h-[5px] rounded-full" style={{ background: i <= n ? 'var(--primary)' : 'var(--control-off)' }} />
        ))}
      </div>
    </div>
  )
}

function Title({ children, sub }: { children: React.ReactNode; sub: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 tabIndex={-1} className="text-title font-extrabold tracking-tight leading-tight outline-none" style={{ color: 'var(--ink)' }}>{children}</h1>
      <p className="text-body font-medium leading-relaxed" style={{ color: 'var(--ink-2)' }}>{sub}</p>
    </div>
  )
}

function IconTile({ children, bg, color, size = 36 }: { children: React.ReactNode; bg: string; color: string; size?: number }) {
  return (
    <span className="shrink-0 rounded-[12px] flex items-center justify-center" style={{ width: size, height: size, background: bg, color }}>
      {children}
    </span>
  )
}

function Intro({ onStart }: { onStart: () => void }) {
  const iphone = useSyncExternalStore<boolean | null>(noSubscribe, isIPhone, () => null)

  const how = [
    { icon: <DeviceMobile size={19} />, bg: 'var(--primary-soft)', color: 'var(--primary-text)', title: 'You tap to pay', body: 'Pay with Apple Pay the way you already do. Nothing changes at the till.' },
    { icon: <Lightning size={19} />, bg: 'var(--warning-soft)', color: 'var(--warning)', title: 'Your iPhone runs a shortcut', body: 'A Shortcuts automation picks up the amount, shop and card, and sends them to Huddle in the background.' },
    { icon: <Check size={19} weight="bold" />, bg: 'var(--income-soft)', color: 'var(--income-text)', title: 'Huddle logs the expense', body: "Shops you've seen before go straight into the right category. A new shop waits for you to pick one, once." },
  ]

  return (
    <>
      <div className="flex flex-col gap-2.5">
        <IconTile bg="var(--inverse)" color="var(--on-inverse)" size={52}><Wallet size={26} /></IconTile>
        <Title sub="Each time you pay with Apple Pay, your iPhone sends the amount and the shop to Huddle. You stop typing in every coffee and grocery run.">
          Log Apple Pay spending automatically
        </Title>
      </div>

      <section aria-labelledby="how" className="rounded-[22px] px-4 pt-4 pb-1" style={card}>
        <h2 id="how" className="text-meta font-extrabold uppercase tracking-wider mb-3" style={{ color: 'var(--ink-2)' }}>What happens when you pay</h2>
        {how.map((h, i) => (
          <div key={h.title} className="flex gap-3.5">
            <div className="flex flex-col items-center">
              <IconTile bg={h.bg} color={h.color}>{h.icon}</IconTile>
              {i < how.length - 1 && <div className="w-0.5 flex-1 my-1" style={{ background: 'var(--track)' }} />}
            </div>
            <div className="pb-4">
              <div className="text-row font-extrabold" style={{ color: 'var(--ink)' }}>{i + 1}. {h.title}</div>
              <div className="text-body font-medium leading-relaxed mt-0.5" style={{ color: 'var(--ink-2)' }}>{h.body}</div>
            </div>
          </div>
        ))}
      </section>

      <section aria-labelledby="sent" className="rounded-[22px] p-4 flex gap-3.5" style={card}>
        <IconTile bg="var(--subtle)" color="var(--ink)"><ShieldCheck size={19} /></IconTile>
        <div>
          <h2 id="sent" className="text-row font-extrabold" style={{ color: 'var(--ink)' }}>Only what&apos;s on the receipt</h2>
          <p className="text-body font-medium leading-relaxed mt-0.5" style={{ color: 'var(--ink-2)' }}>Huddle gets the amount, shop name, card nickname and time. Never your card number, balance or bank login.</p>
        </div>
      </section>

      <div className="flex items-center gap-2 text-meta font-semibold" style={{ color: 'var(--muted)' }}>
        <Clock size={16} aria-hidden="true" />
        <span>About 3 minutes · iPhone with iOS 17 or later</span>
      </div>

      <div className="mt-auto flex flex-col gap-2">
        {iphone === false ? (
          <p className="rounded-[16px] px-4 py-3 text-body font-semibold" style={{ background: 'var(--subtle)', color: 'var(--ink)' }}>
            This needs an iPhone. Open Huddle on your iPhone to set it up.
          </p>
        ) : (
          <button type="button" onClick={onStart} disabled={iphone === null} className={primaryButton} style={primaryStyle}>Set it up</button>
        )}
      </div>
    </>
  )
}

function ShortcutStep({ keyValue, onKey, onNext }: { keyValue: string | null; onKey: (k: string) => void; onNext: () => void }) {
  const { group } = useAppContext()
  const { data: connection } = useAutologConnection()
  const createKey = useCreateAutologKey()
  const [copied, setCopied] = useState(false)
  const started = useRef(false)

  // Someone already connected is here to reread the steps: making a key would
  // stop the one their shortcut uses (and move logging to the active group),
  // so that only happens when they ask for it.
  const make = () => {
    if (!group) return
    // The key belongs to the group payments already go to, if there is one.
    createKey.mutate(connection?.group_id ?? group.id, { onSuccess: onKey })
  }
  // One key per visit to setup for a new connection; going back and forward keeps it.
  useEffect(() => {
    if (keyValue || started.current || !group || connection !== null) return
    started.current = true
    make()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group, keyValue, connection])

  const connected = !keyValue && !!connection

  async function copy() {
    if (!keyValue) return
    try {
      await navigator.clipboard.writeText(keyValue)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <>
      <Title sub="This shortcut is what sends a payment to Huddle. It needs your private key so Huddle knows the payment is yours.">
        Add the Huddle shortcut
      </Title>

      <section aria-labelledby="keyLabel" className="rounded-[22px] p-4 flex flex-col gap-3" style={card}>
        <div className="flex items-center gap-2">
          <Key size={18} style={{ color: 'var(--ink)' }} aria-hidden="true" />
          <h2 id="keyLabel" className="text-row font-extrabold" style={{ color: 'var(--ink)' }}>Your private key</h2>
        </div>
        <div className="flex items-center gap-2.5 rounded-[14px] py-1.5 pr-1.5 pl-3.5" style={{ background: 'var(--subtle)' }}>
          <code className="flex-1 min-w-0 break-all text-body font-semibold" style={{ color: 'var(--ink)' }}>
            {keyValue ?? (connected ? `hk_••••${connection?.key_last4}` : createKey.isError ? 'Couldn’t make a key' : 'Making your key…')}
          </code>
          {connected ? (
            <button type="button" onClick={make} disabled={createKey.isPending} className="h-11 px-3.5 rounded-[12px] text-body font-extrabold disabled:opacity-50" style={secondaryStyle}>
              {createKey.isPending ? 'Making…' : 'New key'}
            </button>
          ) : createKey.isError ? (
            <button type="button" onClick={make} className="h-11 px-3.5 rounded-[12px] text-body font-extrabold" style={secondaryStyle}>Retry</button>
          ) : (
            <button
              type="button"
              onClick={copy}
              disabled={!keyValue}
              className="h-11 px-3.5 rounded-[12px] flex items-center gap-1.5 text-body font-extrabold disabled:opacity-50"
              style={copied ? { background: 'var(--income-soft)', color: 'var(--income-text)' } : secondaryStyle}
            >
              {copied ? <Check size={16} weight="bold" /> : <Copy size={16} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          )}
        </div>
        <p className="text-meta font-semibold leading-relaxed rounded-[12px] px-3 py-2.5" style={{ background: 'var(--warning-soft)', color: 'var(--warning)' }}>
          {connected
            ? 'Your shortcut already has this key. Only make a new one if you’re adding the shortcut again: the current key stops working at once.'
            : 'Anyone with this key can add expenses to your group. Keep it to yourself. You can replace it in settings at any time.'}
        </p>
      </section>

      <NumberedSteps steps={[
        <>Tap <strong>Copy</strong> to copy your key.</>,
        <>Tap <strong>Get the shortcut</strong>. It opens in the Shortcuts app.</>,
        <>Tap <strong>Add Shortcut</strong>, paste your key when it asks, then come back here.</>,
      ]} />

      <div className="mt-auto flex flex-col gap-2">
        {APPLE_PAY_SHORTCUT_URL ? (
          <a href={APPLE_PAY_SHORTCUT_URL} className={primaryButton} style={primaryStyle}>
            Get the shortcut <ArrowSquareOut size={18} weight="bold" />
          </a>
        ) : (
          <p className="rounded-[16px] px-4 py-3 text-body font-semibold text-center" style={{ background: 'var(--subtle)', color: 'var(--ink)' }}>The shortcut link isn&apos;t ready yet.</p>
        )}
        <button type="button" onClick={onNext} disabled={!keyValue && !connected} className={`${secondaryButton} disabled:opacity-50`} style={secondaryStyle}>I&apos;ve added it</button>
      </div>
    </>
  )
}

function AutomationStep({ onNext }: { onNext: () => void }) {
  return (
    <>
      <Title sub="Now tell your iPhone to run the shortcut after each Apple Pay payment. You do this once, in the Shortcuts app.">
        Run it every time you pay
      </Title>

      <NumberedSteps steps={[
        <>Open Shortcuts and go to the Automation tab at the bottom.<br /><Chip>Automation</Chip></>,
        <>Tap <strong>+</strong> to make a new automation, then choose <strong>Transaction</strong>.<br /><Chip>+</Chip><Chip>Transaction</Chip></>,
        <>Tick the cards you pay household costs with. Leave the other options on <strong>Any</strong>.</>,
        <>Pick <strong>Run Immediately</strong> so it doesn&apos;t ask you every time, then tap Next.<br /><Chip>Run Immediately</Chip></>,
        <>Choose <strong>{APPLE_PAY_SHORTCUT_NAME}</strong> from your shortcuts. That&apos;s it.<br /><Chip tone="strong"><Lightning size={12} weight="fill" />{APPLE_PAY_SHORTCUT_NAME}</Chip></>,
      ]} />

      <div className="flex gap-2.5 items-start rounded-[16px] px-3.5 py-3" style={{ background: 'var(--primary-soft)' }}>
        <Info size={18} className="shrink-0 mt-px" style={{ color: 'var(--primary-text)' }} aria-hidden="true" />
        <p className="text-body font-semibold leading-relaxed" style={{ color: 'var(--ink)' }}>
          Want it silent? Turn off <strong>Notify When Run</strong> on the same screen. Huddle still logs every payment.
        </p>
      </div>

      <div className="mt-auto flex flex-col gap-2">
        <button type="button" onClick={onNext} className={primaryButton} style={primaryStyle}>Done, test it</button>
        <a href="shortcuts://" className={secondaryButton} style={secondaryStyle}>Open Shortcuts <ArrowSquareOut size={18} weight="bold" /></a>
      </div>
    </>
  )
}

function TestStep({ onNext }: { onNext: () => void }) {
  const [since] = useState(() => Date.now())
  const { data: connection } = useAutologConnection({ poll: true })
  const lastSeen = Math.max(Date.parse(connection?.last_received_at ?? '') || 0, Date.parse(connection?.last_test_at ?? '') || 0)
  // Allow for the server's clock running a little behind the device's.
  const received = lastSeen > since - 60_000

  return (
    <>
      <Title sub="Run a quick test, or just pay for something with Apple Pay. It shows up here the moment Huddle gets it.">
        Check it&apos;s working
      </Title>

      <div role="status" className="rounded-[22px] px-5 py-7 flex flex-col items-center gap-3.5 text-center" style={card}>
        {received ? (
          <>
            <IconTile bg="var(--income)" color="#fff" size={56}><Check size={28} weight="bold" /></IconTile>
            <div>
              <div className="text-section font-extrabold" style={{ color: 'var(--ink)' }}>Test received</div>
              <div className="text-body font-medium mt-1" style={{ color: 'var(--ink-2)' }}>Your iPhone and Huddle are talking. Real payments will now log on their own.</div>
            </div>
          </>
        ) : (
          <>
            <span className="relative w-14 h-14 flex items-center justify-center">
              <span aria-hidden="true" className="absolute inset-0 rounded-full animate-ping" style={{ background: 'var(--primary-line)', opacity: 0.5 }} />
              <IconTile bg="var(--primary-soft)" color="var(--primary-text)" size={56}><Wallet size={26} /></IconTile>
            </span>
            <div>
              <div className="text-section font-extrabold" style={{ color: 'var(--ink)' }}>Waiting for a payment…</div>
              <div className="text-body font-medium mt-1" style={{ color: 'var(--ink-2)' }}>Keep this screen open. Nothing has arrived yet.</div>
            </div>
            <a
              href={`shortcuts://run-shortcut?name=${encodeURIComponent(APPLE_PAY_SHORTCUT_NAME)}`}
              className="mt-1 h-12 px-5 rounded-[14px] flex items-center gap-2 text-body font-extrabold"
              style={{ background: 'var(--inverse)', color: 'var(--on-inverse)' }}
            >
              <Lightning size={16} weight="fill" /> Run a test now
            </a>
            <div className="text-meta font-semibold" style={{ color: 'var(--muted)' }}>Opens Shortcuts for a second and sends an AED 0.00 test. It won&apos;t count toward your budget.</div>
          </>
        )}
      </div>

      <details className="rounded-[18px] px-4" style={card}>
        <summary className="list-none cursor-pointer flex items-center justify-between min-h-[52px] text-body font-extrabold" style={{ color: 'var(--ink)' }}>
          Nothing showing up?
          <CaretDown size={16} weight="bold" style={{ color: 'var(--icon-subtle)' }} aria-hidden="true" />
        </summary>
        <ul className="list-disc pl-5 pb-4 flex flex-col gap-2 text-body font-semibold leading-relaxed" style={{ color: 'var(--ink-2)' }}>
          <li>The automation is set to Run Immediately, not Ask Before Running.</li>
          <li>You ticked the card you paid with.</li>
          <li>Your key was pasted in full, with no spaces. Go back a step to copy it again.</li>
          <li>Your iPhone had a connection when you paid.</li>
        </ul>
      </details>

      <div className="mt-auto flex flex-col gap-2">
        {received ? (
          <button type="button" onClick={onNext} className={primaryButton} style={primaryStyle}>Finish</button>
        ) : (
          <Link href="/dashboard" className={secondaryButton} style={{ color: 'var(--ink-2)' }}>I&apos;ll test it later</Link>
        )}
      </div>
    </>
  )
}

function Connected() {
  const rows = [
    { icon: <ShoppingCart size={18} />, bg: 'var(--income-soft)', color: 'var(--income-text)', title: 'Shops you know file themselves', body: 'Once you pick a category for a shop, its next payment goes straight there.' },
    { icon: <WarningCircle size={18} />, bg: 'var(--warning-soft)', color: 'var(--warning)', title: 'New shops wait in To review', body: 'Pick a category once and Huddle remembers it for next time.' },
    { icon: <UsersThree size={18} />, bg: 'var(--primary-soft)', color: 'var(--primary-text)', title: 'Logged as paid by you', body: 'Everyone in your group sees it, same as an expense you add by hand.' },
  ]
  return (
    <>
      <div className="flex flex-col items-center text-center gap-3 pt-4">
        <IconTile bg="var(--income)" color="#fff" size={72}><Check size={34} weight="bold" /></IconTile>
        <h1 tabIndex={-1} className="text-title font-extrabold tracking-tight outline-none mt-1.5" style={{ color: 'var(--ink)' }}>Apple Pay auto-log is on</h1>
        <p className="text-body font-medium max-w-[300px]" style={{ color: 'var(--ink-2)' }}>From your next tap, payments land in Huddle without you lifting a finger.</p>
      </div>

      <section aria-labelledby="next" className="rounded-[22px] px-4 py-1" style={card}>
        <h2 id="next" className="text-meta font-extrabold uppercase tracking-wider mt-3.5 mb-1" style={{ color: 'var(--ink-2)' }}>What happens from now on</h2>
        {rows.map((r, i) => (
          <div key={r.title} className="flex gap-3 py-3" style={{ borderBottom: i === rows.length - 1 ? 'none' : '1px solid var(--hairline)' }}>
            <IconTile bg={r.bg} color={r.color}>{r.icon}</IconTile>
            <div>
              <div className="text-row font-extrabold" style={{ color: 'var(--ink)' }}>{r.title}</div>
              <div className="text-body font-medium mt-0.5" style={{ color: 'var(--ink-2)' }}>{r.body}</div>
            </div>
          </div>
        ))}
      </section>

      <p className="rounded-[16px] px-3.5 py-3 text-body font-semibold" style={{ background: 'var(--subtle)', color: 'var(--ink)' }}>
        Paid in cash or with a physical card? Add it with <strong>+</strong> as usual.
      </p>

      <div className="mt-auto flex flex-col gap-2">
        <Link href="/dashboard" className={primaryButton} style={primaryStyle}>Go to Home</Link>
        <Link href="/automations/apple-pay/settings" className={secondaryButton} style={{ color: 'var(--ink-2)' }}>Auto-log settings</Link>
      </div>
    </>
  )
}

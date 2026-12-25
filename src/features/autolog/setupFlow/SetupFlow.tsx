'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import {
  ArrowSquareOut, CaretDown, CaretLeft, Check, Clock, Copy, DeviceMobile, Info, Lightning, ShieldCheck,
  ShoppingCart, UsersThree, Wallet, WarningCircle,
} from '@phosphor-icons/react'
import { AUTOLOG_PATH } from '@/lib/constants'
import { useAppContext } from '@/features/common/queries'
import { isIPhone, useAutologConnection, useCreateAutologKey, useRevealAutologKey } from '../queries'
import {
  BackButton, Chip, NumberedSteps, card, primaryButton, primaryStyle, secondaryButton, secondaryStyle,
} from '../autologUi/AutologUi'

const noSubscribe = () => () => {}

type Step = 'intro' | 'automation' | 'action' | 'test' | 'connected'
const NUMBERED: Partial<Record<Step, number>> = { automation: 1, action: 2, test: 3 }

// The whole setup is one screen so the one-time key stays in memory: it is
// never put in the URL or the persisted query cache.
export default function SetupFlow() {
  const [step, setStep] = useState<Step>('intro')
  const [key, setKey] = useState<string | null>(null)
  const top = useRef<HTMLDivElement>(null)

  const go = (next: Step) => {
    setStep(next)
    // The page scrolls inside the app column, not the window.
    top.current?.scrollIntoView({ block: 'start' })
    // Move focus to the new step's heading for screen readers.
    requestAnimationFrame(() => top.current?.querySelector('h1')?.focus())
  }

  const back = (): Step | null =>
    step === 'automation' ? 'intro' : step === 'action' ? 'automation' : step === 'test' ? 'action' : null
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

      {step === 'intro' && <Intro onStart={() => go('automation')} />}
      {step === 'automation' && <AutomationStep onNext={() => go('action')} />}
      {step === 'action' && <ActionStep keyValue={key} onKey={setKey} onNext={() => go('test')} />}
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
    { icon: <Lightning size={19} />, bg: 'var(--warning-soft)', color: 'var(--warning)', title: 'Your iPhone runs an automation', body: 'A Shortcuts automation picks up the amount, shop and card, and sends them to Huddle in the background.' },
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
        <span>About 5 minutes · iPhone with iOS 17 or later</span>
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

function AutomationStep({ onNext }: { onNext: () => void }) {
  return (
    <>
      <Title sub="First, tell your iPhone to do something each time you pay with Apple Pay. You set this up once, in the Shortcuts app.">
        Make the automation
      </Title>

      <NumberedSteps steps={[
        <>Open the Shortcuts app and tap <strong>Automation</strong> at the bottom.<br /><Chip>Automation</Chip></>,
        <>Tap <strong>+</strong> at the top right, then scroll down and tap <strong>Wallet</strong>.<br /><Chip>+</Chip><Chip>Wallet</Chip></>,
        <>Tap <strong>Choose</strong>, tick the cards you pay household costs with, then tap <strong>Done</strong>. It now reads &ldquo;When I tap any of &hellip; Wallet passes or payment cards&rdquo;.</>,
        <>Pick <strong>Run Immediately</strong> so it doesn&apos;t ask you every time, then tap <strong>Next</strong>.<br /><Chip>Run Immediately</Chip><Chip>Next</Chip></>,
        <>Tap <strong>New Blank Automation</strong>. Keep this screen open in Shortcuts and come back here.<br /><Chip>New Blank Automation</Chip></>,
      ]} />

      <div className="flex gap-2.5 items-start rounded-[16px] px-3.5 py-3" style={{ background: 'var(--primary-soft)' }}>
        <Info size={18} className="shrink-0 mt-px" style={{ color: 'var(--primary-text)' }} aria-hidden="true" />
        <p className="text-body font-semibold leading-relaxed" style={{ color: 'var(--ink)' }}>
          Don&apos;t see <strong>Wallet</strong>? Some iOS versions call it <strong>Transaction</strong>. It works the same way. Turn off <strong>Notify When Run</strong> on the same screen if you want it silent.
        </p>
      </div>

      <div className="mt-auto flex flex-col gap-2">
        <button type="button" onClick={onNext} className={primaryButton} style={primaryStyle}>Next: send payments to Huddle</button>
        <a href="shortcuts://" className={secondaryButton} style={secondaryStyle}>Open Shortcuts <ArrowSquareOut size={18} weight="bold" /></a>
      </div>
    </>
  )
}

// A value to paste into Shortcuts, with its own Copy button. Only one thing
// fits on the clipboard, so each value is copied right before it's needed.
function CopyRow({ label, value, shown, disabled }: { label: string; value: string | null; shown?: React.ReactNode; disabled?: boolean }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      setCopied(false)
    }
  }
  return (
    <div className="flex items-center gap-2.5 rounded-[14px] py-1.5 pr-1.5 pl-3.5 mt-2" style={{ background: 'var(--subtle)' }}>
      <code className="flex-1 min-w-0 break-all text-meta font-semibold" style={{ color: 'var(--ink)' }}>{shown ?? value}</code>
      <button
        type="button"
        onClick={copy}
        disabled={!value || disabled}
        aria-label={`Copy ${label}`}
        className="h-10 px-3 rounded-[12px] flex items-center gap-1.5 text-body font-extrabold disabled:opacity-50 shrink-0"
        style={copied ? { background: 'var(--income-soft)', color: 'var(--income-text)' } : secondaryStyle}
      >
        {copied ? <Check size={16} weight="bold" /> : <Copy size={16} />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}

function ActionStep({ keyValue, onKey, onNext }: { keyValue: string | null; onKey: (k: string) => void; onNext: () => void }) {
  const { group } = useAppContext()
  const { data: connection } = useAutologConnection()
  const createKey = useCreateAutologKey()
  const reveal = useRevealAutologKey()
  const [oldKey, setOldKey] = useState(false)
  const started = useRef(false)
  const url = useSyncExternalStore(noSubscribe, () => `${window.location.origin}${AUTOLOG_PATH}`, () => null)

  // Someone already connected gets their current key back, so they can copy it
  // again. A new key only comes when they ask: it stops the one their
  // automation uses (and moves logging to the active group).
  const make = () => {
    if (!group) return
    // The key belongs to the group payments already go to, if there is one.
    createKey.mutate(connection?.group_id ?? group.id, { onSuccess: k => { setOldKey(false); onKey(k) } })
  }
  const show = () => reveal.mutate(undefined, { onSuccess: k => (k ? onKey(k) : setOldKey(true)) })
  // Once per visit to setup; going back and forward keeps the key.
  useEffect(() => {
    if (keyValue || started.current || !group || connection === undefined) return
    started.current = true
    if (connection) show()
    else make()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group, keyValue, connection])

  const connected = !keyValue && !!connection
  const failed = createKey.isError || reveal.isError
  const header = keyValue ? `Bearer ${keyValue}` : null
  const headerShown = keyValue
    ? `Bearer ${keyValue}`
    : oldKey ? `Bearer hk_••••${connection?.key_last4}` : failed ? 'Couldn’t get your key' : 'Getting your key…'

  return (
    <>
      <Title sub="Now add one action to the automation. It sends the amount, shop and card to Huddle each time you pay.">
        Send payments to Huddle
      </Title>

      <NumberedSteps steps={[
        <>Tap <strong>Add Action</strong>, search for <strong>Get Contents of URL</strong> and tap it.<br /><Chip>Get Contents of URL</Chip></>,
        <>Copy this address, tap <strong>URL</strong> in the action and paste it.<CopyRow label="address" value={url} /></>,
        <>Tap the <strong>&gt;</strong> arrow on the action to show more, then set <strong>Method</strong> to <strong>POST</strong>.<br /><Chip>Method: POST</Chip></>,
        <>
          Under <strong>Headers</strong>, tap <strong>Add new header</strong>. Type <strong>Authorization</strong> as the key, then copy this and paste it as the text.
          <CopyRow label="your key" value={header} shown={headerShown} />
          {oldKey && !keyValue && (
            <div className="flex items-center gap-2 mt-2">
              <span className="flex-1 text-meta font-semibold leading-relaxed" style={{ color: 'var(--muted)' }}>
                Your key was made before Huddle could show keys again. Make a new one and paste it here instead. The old one stops working.
              </span>
              <button type="button" onClick={make} disabled={createKey.isPending} className="h-10 px-3 rounded-[12px] text-body font-extrabold disabled:opacity-50 shrink-0" style={secondaryStyle}>
                {createKey.isPending ? 'Making…' : 'New key'}
              </button>
            </div>
          )}
          {failed && !keyValue && !oldKey && (
            <button type="button" onClick={connected ? show : make} className="mt-2 h-10 px-3 rounded-[12px] text-body font-extrabold" style={secondaryStyle}>Try again</button>
          )}
        </>,
        <>
          Set <strong>Request Body</strong> to <strong>JSON</strong>. Tap <strong>Add new field</strong>, choose <strong>Text</strong>, and add these three:
          <ul className="mt-2 flex flex-col gap-1.5">
            <FieldRow name="amount" value="Amount" />
            <FieldRow name="merchant" value="Merchant" />
            <FieldRow name="card" value="Card or Pass" />
          </ul>
          <span className="block mt-2 text-meta font-semibold leading-relaxed" style={{ color: 'var(--ink-2)' }}>
            Type the name exactly as shown, all lowercase. For the value, tap <strong>Shortcut Input</strong> above the keyboard, tap it again in the box, and pick the item.
          </span>
        </>,
        <>Tap <strong>Done</strong> at the top right to save the automation.<br /><Chip>Done</Chip></>,
      ]} />

      <details className="rounded-[18px] px-4" style={card}>
        <summary className="list-none cursor-pointer flex items-center justify-between min-h-[52px] text-body font-extrabold" style={{ color: 'var(--ink)' }}>
          Optional: send the exact time too
          <CaretDown size={16} weight="bold" style={{ color: 'var(--icon-subtle)' }} aria-hidden="true" />
        </summary>
        <p className="pb-4 text-body font-semibold leading-relaxed" style={{ color: 'var(--ink-2)' }}>
          Without it, Huddle uses the moment the payment arrives, which is nearly always the same. To add it, make a fourth Text field named <strong>date</strong>. For the value pick <strong>Current Date</strong>, tap it, and set <strong>Date Format</strong> to <strong>ISO 8601</strong> (turn on <strong>Include ISO 8601 Time</strong> if you see it). Other formats are ignored.
        </p>
      </details>

      <div className="mt-auto flex flex-col gap-2">
        <button type="button" onClick={onNext} disabled={!keyValue && !oldKey} className={`${primaryButton} disabled:opacity-50`} style={primaryStyle}>Done, test it</button>
        <a href="shortcuts://" className={secondaryButton} style={secondaryStyle}>Open Shortcuts <ArrowSquareOut size={18} weight="bold" /></a>
      </div>
    </>
  )
}

function FieldRow({ name, value }: { name: string; value: string }) {
  return (
    <li className="flex items-center gap-2 flex-wrap">
      <code className="rounded-[8px] px-2 py-0.5 text-meta font-extrabold" style={{ background: 'var(--subtle)', color: 'var(--ink)' }}>{name}</code>
      <span className="text-meta font-semibold" style={{ color: 'var(--muted)' }}>→</span>
      <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-meta font-extrabold" style={{ background: 'var(--inverse)', color: 'var(--on-inverse)' }}>
        <span className="opacity-70">Shortcut Input ›</span> {value}
      </span>
    </li>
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
      <Title sub="Send Huddle a test from the automation, or just pay for something with Apple Pay. It shows up here the moment Huddle gets it.">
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
          </>
        )}
      </div>

      {!received && (
        <NumberedSteps steps={[
          <>In Shortcuts, open your new automation from the <strong>Automation</strong> tab.</>,
          <>Tap the <strong>▶</strong> play button at the bottom right. It sends an AED 0.00 test that won&apos;t count toward your budget.<br /><Chip>▶</Chip></>,
          <>Come back here. If Shortcuts shows <code>{'{"result":"test"}'}</code>, it worked and this screen ticks over.</>,
        ]} />
      )}

      <details className="rounded-[18px] px-4" style={card}>
        <summary className="list-none cursor-pointer flex items-center justify-between min-h-[52px] text-body font-extrabold" style={{ color: 'var(--ink)' }}>
          Nothing showing up?
          <CaretDown size={16} weight="bold" style={{ color: 'var(--icon-subtle)' }} aria-hidden="true" />
        </summary>
        <ul className="list-disc pl-5 pb-4 flex flex-col gap-2 text-body font-semibold leading-relaxed" style={{ color: 'var(--ink-2)' }}>
          <li><strong>unknown_key</strong> or <strong>missing_key</strong>: the Authorization header should be <strong>Bearer</strong>, one space, then your key. If you made a new key since, paste that one.</li>
          <li><strong>bad_body</strong>: set Request Body to <strong>JSON</strong>, not Form.</li>
          <li><strong>bad_amount</strong>: the <strong>amount</strong> field should be Shortcut Input › Amount.</li>
          <li><strong>paused</strong>: auto-log is paused in its settings.</li>
          <li>The Method is <strong>POST</strong> and the field names are all lowercase.</li>
          <li>For real payments: the automation is set to Run Immediately, and you ticked the card you paid with.</li>
        </ul>
      </details>

      <div className="mt-auto flex flex-col gap-2">
        {received ? (
          <button type="button" onClick={onNext} className={primaryButton} style={primaryStyle}>Finish</button>
        ) : (
          <>
            <a href="shortcuts://" className={secondaryButton} style={secondaryStyle}>Open Shortcuts <ArrowSquareOut size={18} weight="bold" /></a>
            <Link href="/dashboard" className={secondaryButton} style={{ color: 'var(--ink-2)' }}>I&apos;ll test it later</Link>
          </>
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

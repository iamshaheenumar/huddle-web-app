'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CaretRight, Check, Copy, PlugsConnected, X } from '@phosphor-icons/react'
import Toggle from '@/features/common/Toggle'
import ConfirmSheet from '@/features/common/ConfirmSheet'
import { useGroups } from '@/features/common/queries'
import {
  useAutologConnection, useCreateAutologKey, useDeleteMerchantRule, useRevealAutologKey, useDisconnectAutolog, useMerchantRules,
  useUpdateAutologSettings, type AutologMode,
} from '../queries'
import { BackButton, card, primaryButton, primaryStyle } from '../autologUi/AutologUi'

const sectionTitle = 'text-meta font-extrabold uppercase tracking-wider'

export default function SettingsView() {
  const router = useRouter()
  const { data: connection } = useAutologConnection()
  const { data: groups } = useGroups()
  const { data: rules } = useMerchantRules(connection?.group_id)
  const update = useUpdateAutologSettings()
  const replaceKey = useCreateAutologKey()
  const reveal = useRevealAutologKey()
  const disconnect = useDisconnectAutolog()
  const deleteRule = useDeleteMerchantRule()
  // The key on screen: shown again on request, or just replaced.
  const [shownKey, setShownKey] = useState<string | null>(null)
  const [replaced, setReplaced] = useState(false)
  const [oldKey, setOldKey] = useState(false)
  const [copied, setCopied] = useState(false)
  const [confirmOff, setConfirmOff] = useState(false)

  if (connection === undefined) return <div className="min-h-screen" style={{ background: 'var(--background)' }} />

  if (connection === null) {
    return (
      <div className="flex flex-col min-h-screen px-5 pt-12 gap-5" style={{ background: 'var(--background)' }}>
        <BackButton href="/profile" />
        <h1 className="text-title font-extrabold" style={{ color: 'var(--ink)' }}>Apple Pay auto-log is off</h1>
        <Link href="/automations/apple-pay" className={primaryButton} style={primaryStyle}>Set it up</Link>
      </div>
    )
  }

  const groupName = groups?.find(g => g.id === connection.group_id)?.name
  const last = connection.last_received_at ? timeAgo(connection.last_received_at) : null
  const error = update.error ?? replaceKey.error ?? reveal.error ?? deleteRule.error

  async function copyKey() {
    if (!shownKey) return
    await navigator.clipboard.writeText(shownKey).then(() => setCopied(true), () => setCopied(false))
  }

  return (
    <div className="flex flex-col min-h-screen px-5 pt-12 pb-[calc(env(safe-area-inset-bottom)+24px)] gap-3.5" style={{ background: 'var(--background)' }}>
      <div className="flex items-center gap-3 mb-1">
        <BackButton href="/profile" />
        <h1 className="text-section font-extrabold" style={{ color: 'var(--ink)' }}>Apple Pay auto-log</h1>
      </div>

      <section aria-label="Status" className="rounded-[22px] p-4 flex items-center gap-3" style={card}>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 text-row font-extrabold" style={{ color: 'var(--ink)' }}>
            <span aria-hidden="true" className="w-2 h-2 rounded-full" style={{ background: connection.paused ? 'var(--icon-subtle)' : 'var(--income)' }} />
            {connection.paused ? 'Paused' : 'Logging payments'}
          </div>
          <div className="text-meta font-semibold mt-1" style={{ color: 'var(--muted)' }}>
            {connection.paused
              ? 'Payments sent while paused are ignored.'
              : [groupName && `Into ${groupName}`, last ? `last one ${last}` : 'nothing received yet'].filter(Boolean).join(' · ')}
          </div>
        </div>
        <Toggle label="Log payments" checked={!connection.paused} disabled={update.isPending} onChange={on => update.mutate({ paused: !on })} />
      </section>

      <fieldset className="rounded-[22px] px-4 py-1.5" style={card}>
        <legend className="sr-only">When a payment comes in</legend>
        <div aria-hidden="true" className={`${sectionTitle} pt-3 pb-1`} style={{ color: 'var(--ink-2)' }}>When a payment comes in</div>
        {([
          ['auto', 'Log known shops straight away', 'New shops still wait in To review.'],
          ['ask', 'Ask me about every payment', 'Everything waits in To review until you log it.'],
        ] as [AutologMode, string, string][]).map(([mode, title, body], i) => (
          <label key={mode} className="flex gap-3 items-start py-3 cursor-pointer" style={{ borderTop: i ? '1px solid var(--hairline)' : 'none' }}>
            <input
              type="radio"
              name="mode"
              checked={connection.mode === mode}
              disabled={update.isPending}
              onChange={() => update.mutate({ mode })}
              className="w-5 h-5 mt-0.5 shrink-0"
              style={{ accentColor: 'var(--primary)' }}
            />
            <span>
              <span className="block text-row font-extrabold" style={{ color: 'var(--ink)' }}>{title}</span>
              <span className="block text-body font-medium mt-0.5" style={{ color: 'var(--ink-2)' }}>{body}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <section aria-labelledby="rules" className="rounded-[22px] px-4 py-1.5" style={card}>
        <h2 id="rules" className={`${sectionTitle} pt-3 pb-1`} style={{ color: 'var(--ink-2)' }}>Shop rules{rules?.length ? ` · ${rules.length}` : ''}</h2>
        {rules?.length === 0 && (
          <p className="text-body font-medium py-3" style={{ color: 'var(--muted)' }}>None yet. They&apos;re made when you log a payment from To review.</p>
        )}
        <ul>
          {rules?.map(r => (
            <li key={r.merchant_key} className="flex items-center gap-2 py-1.5" style={{ borderTop: '1px solid var(--hairline)' }}>
              <span className="flex-1 min-w-0 truncate text-body font-bold" style={{ color: 'var(--ink)' }}>{r.merchant}</span>
              <span className="text-body font-semibold truncate" style={{ color: 'var(--ink-2)' }}>{r.categories?.name}</span>
              <button
                type="button"
                aria-label={`Forget the rule for ${r.merchant}`}
                disabled={deleteRule.isPending}
                onClick={() => deleteRule.mutate({ groupId: connection.group_id, merchantKey: r.merchant_key })}
                className="w-11 h-11 -mr-2 flex items-center justify-center disabled:opacity-50"
                style={{ color: 'var(--icon-subtle)' }}
              >
                <X size={15} weight="bold" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="keyHead" className="rounded-[22px] p-4 flex flex-col gap-2.5" style={card}>
        <h2 id="keyHead" className={sectionTitle} style={{ color: 'var(--ink-2)' }}>Private key</h2>
        <div className="flex items-center gap-2">
          <code className="flex-1 min-w-0 break-all text-body font-semibold" style={{ color: 'var(--ink)' }}>
            {shownKey ?? `hk_••••${connection.key_last4}`}
          </code>
          {shownKey ? (
            <button type="button" onClick={copyKey} className="h-11 px-3 rounded-[12px] flex items-center gap-1.5 text-body font-extrabold"
              style={copied ? { background: 'var(--income-soft)', color: 'var(--income-text)' } : { border: '1px solid var(--line)', color: 'var(--ink)' }}>
              {copied ? <Check size={15} weight="bold" /> : <Copy size={15} />}{copied ? 'Copied' : 'Copy'}
            </button>
          ) : !oldKey && (
            <button type="button" disabled={reveal.isPending}
              onClick={() => reveal.mutate(undefined, { onSuccess: k => { setCopied(false); if (k) setShownKey(k); else setOldKey(true) } })}
              className="h-11 px-3 rounded-[12px] text-body font-extrabold disabled:opacity-50" style={{ border: '1px solid var(--line)', color: 'var(--ink)' }}>
              {reveal.isPending ? 'Showing…' : 'Show'}
            </button>
          )}
        </div>
        <p className="text-meta font-semibold leading-relaxed" style={{ color: 'var(--muted)' }}>
          {replaced
            ? 'Your old key has stopped working. In Shortcuts, open your Huddle automation, tap the Authorization header and paste this after “Bearer ”.'
            : oldKey
              ? 'This key was made before Huddle could show keys again. Replace it to get one you can copy, then paste it into the Authorization header of your Huddle automation.'
              : 'Your automation in Shortcuts sends this key with each payment. Keep it to yourself: anyone with it can add expenses to your group.'}
        </p>
        <button type="button" disabled={replaceKey.isPending}
          onClick={() => replaceKey.mutate(connection.group_id, { onSuccess: k => { setShownKey(k); setReplaced(true); setOldKey(false); setCopied(false) } })}
          className="self-start h-10 text-body font-extrabold disabled:opacity-50" style={{ color: oldKey ? 'var(--primary-text)' : 'var(--danger-text)' }}>
          {replaceKey.isPending ? 'Replacing…' : 'Replace key'}
        </button>
        {!replaced && !oldKey && (
          <p className="text-meta font-semibold leading-relaxed -mt-1.5" style={{ color: 'var(--muted)' }}>
            Replacing stops the current key at once. Only do it if you think someone else has it.
          </p>
        )}
      </section>

      <Link href="/automations/apple-pay" className="flex items-center justify-between min-h-[52px] px-4 rounded-[18px] text-row font-extrabold" style={{ ...card, color: 'var(--ink)' }}>
        See setup steps again
        <CaretRight size={16} weight="bold" style={{ color: 'var(--icon-subtle)' }} aria-hidden="true" />
      </Link>

      {error && <p className="text-meta font-semibold rounded-xl px-3 py-2" style={{ color: 'var(--danger-text)', background: 'var(--danger-soft)' }}>{error.message}</p>}

      <div className="mt-auto pt-3 flex flex-col gap-1.5">
        <button type="button" onClick={() => setConfirmOff(true)} className="h-[52px] rounded-[16px] text-row font-extrabold" style={{ ...card, color: 'var(--danger-text)' }}>
          Turn off auto-log
        </button>
        <p className="text-center text-meta font-semibold" style={{ color: 'var(--muted)' }}>Also delete the automation in Shortcuts so it stops running.</p>
      </div>

      <ConfirmSheet
        open={confirmOff}
        onClose={() => setConfirmOff(false)}
        icon={<PlugsConnected size={24} />}
        title="Turn off Apple Pay auto-log?"
        description="Your key stops working right away. Payments already in To review stay there."
        confirmLabel="Turn off"
        pendingLabel="Turning off…"
        pending={disconnect.isPending}
        error={disconnect.error?.message}
        onConfirm={() => disconnect.mutate(undefined, { onSuccess: () => { setConfirmOff(false); router.push('/profile') } })}
      />
    </div>
  )
}

function timeAgo(iso: string) {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  return days === 1 ? 'yesterday' : `${days} days ago`
}

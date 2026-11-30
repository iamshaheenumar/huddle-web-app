'use client'

import { useState } from 'react'
import Link from 'next/link'
import { CaretLeft, MagnifyingGlass, X } from '@phosphor-icons/react'
import Toggle from '@/features/common/Toggle'
import MemberAvatar from '@/features/common/MemberAvatar'
import {
  useAdminFindUsers, useAdminFlagUsers, useAdminFlags, useIsAppAdmin, useSetFlagGlobal, useSetUserFlag,
  type AdminFlag,
} from '../queries'

const card = { background: 'var(--card)', border: '1px solid var(--hairline)' }

// Switch feature flags for everyone or for single users. Only app_admins can
// load or change anything here; the RPCs enforce it.
export default function FlagsAdmin() {
  const { data: isAdmin } = useIsAppAdmin()
  const { data: flags, error } = useAdminFlags(isAdmin === true)

  return (
    <div className="flex flex-col min-h-screen pb-28" style={{ background: 'var(--background)' }}>
      <div className="flex items-center gap-3 px-5 pt-12">
        <Link href="/profile" aria-label="Back" className="w-11 h-11 rounded-[14px] flex items-center justify-center" style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }}>
          <CaretLeft size={17} weight="bold" />
        </Link>
        <h1 className="text-section font-extrabold" style={{ color: 'var(--ink)' }}>Feature flags</h1>
      </div>

      {isAdmin === false && (
        <p className="mx-5 mt-6 text-body font-medium" style={{ color: 'var(--muted)' }}>Not available.</p>
      )}
      {error && (
        <p className="mx-5 mt-6 text-meta font-semibold rounded-xl px-3 py-2" style={{ color: 'var(--danger-text)', background: 'var(--danger-soft)' }}>{error.message}</p>
      )}
      {flags?.map(flag => <FlagCard key={flag.key} flag={flag} />)}
    </div>
  )
}

function FlagCard({ flag }: { flag: AdminFlag }) {
  const setGlobal = useSetFlagGlobal()
  const setUser = useSetUserFlag()
  const { data: users } = useAdminFlagUsers(flag.key)
  const [query, setQuery] = useState('')
  const { data: matches } = useAdminFindUsers(query)
  const listed = new Set(users?.map(u => u.user_id))
  const failed = setGlobal.error ?? setUser.error

  return (
    <section aria-labelledby={`flag-${flag.key}`} className="mx-5 mt-5 rounded-[22px] p-4" style={card}>
      <h2 id={`flag-${flag.key}`} className="text-row font-extrabold" style={{ color: 'var(--ink)' }}>
        <code>{flag.key}</code>
      </h2>
      {flag.description && <p className="text-meta font-medium mt-1" style={{ color: 'var(--muted)' }}>{flag.description}</p>}

      <div className="flex items-center justify-between gap-3 mt-4 py-3" style={{ borderTop: '1px solid var(--hairline)' }}>
        <div>
          <div className="text-body font-bold" style={{ color: 'var(--ink)' }}>Everyone</div>
          <div className="text-meta font-medium" style={{ color: 'var(--muted)' }}>
            {flag.enabled_for_all ? 'On for all users, except those set to Off below' : 'Off, except for users set to On below'}
          </div>
        </div>
        <Toggle
          label={`${flag.key} for everyone`}
          checked={flag.enabled_for_all}
          disabled={setGlobal.isPending}
          onChange={enabled => setGlobal.mutate({ key: flag.key, enabled })}
        />
      </div>

      <div className="text-meta font-bold mt-2 mb-1" style={{ color: 'var(--ink-2)' }}>Users</div>
      {users?.length === 0 && (
        <p className="text-meta font-medium py-2" style={{ color: 'var(--muted)' }}>No one yet. Add a user to test this.</p>
      )}
      <ul className="flex flex-col">
        {users?.map(u => (
          <li key={u.user_id} className="flex items-center gap-3 py-2.5" style={{ borderBottom: '1px solid var(--hairline)' }}>
            <MemberAvatar name={u.display_name} color={u.avatar_color} size={32} fontSize={12} />
            <div className="flex-1 min-w-0">
              <div className="text-body font-bold truncate" style={{ color: 'var(--ink)' }}>{u.display_name}</div>
              {u.email && <div className="text-meta font-medium truncate" style={{ color: 'var(--muted)' }}>{u.email}</div>}
            </div>
            <Toggle
              size="sm"
              label={`${flag.key} for ${u.display_name}`}
              checked={u.enabled}
              disabled={setUser.isPending}
              onChange={enabled => setUser.mutate({ key: flag.key, userId: u.user_id, enabled })}
            />
            <button
              type="button"
              aria-label={`Remove ${u.display_name}; they follow Everyone`}
              disabled={setUser.isPending}
              onClick={() => setUser.mutate({ key: flag.key, userId: u.user_id, enabled: null })}
              className="w-11 h-11 -mr-2 flex items-center justify-center rounded-full disabled:opacity-50"
              style={{ color: 'var(--icon-subtle)' }}
            >
              <X size={16} weight="bold" />
            </button>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex items-center gap-2 rounded-[15px] px-3.5 py-2.5" style={{ background: 'var(--subtle)' }}>
        <MagnifyingGlass size={18} style={{ color: 'var(--muted)' }} aria-hidden="true" />
        <input
          aria-label={`Find a user to add to ${flag.key}`}
          placeholder="Add a user by name or email"
          value={query}
          onChange={e => setQuery(e.target.value)}
          className="flex-1 min-w-0 bg-transparent outline-none text-input font-semibold"
          style={{ color: 'var(--ink)' }}
        />
      </div>
      {matches && matches.length > 0 && (
        <ul className="mt-2 flex flex-col">
          {matches.filter(m => !listed.has(m.user_id)).map(m => (
            <li key={m.user_id}>
              <button
                type="button"
                disabled={setUser.isPending}
                onClick={() => {
                  setUser.mutate({ key: flag.key, userId: m.user_id, enabled: true })
                  setQuery('')
                }}
                className="w-full flex items-center gap-3 py-2.5 text-left disabled:opacity-50"
              >
                <MemberAvatar name={m.display_name} color={m.avatar_color} size={32} fontSize={12} />
                <span className="flex-1 min-w-0">
                  <span className="block text-body font-bold truncate" style={{ color: 'var(--ink)' }}>{m.display_name}</span>
                  {m.email && <span className="block text-meta font-medium truncate" style={{ color: 'var(--muted)' }}>{m.email}</span>}
                </span>
                <span className="text-meta font-extrabold" style={{ color: 'var(--primary-text)' }}>Turn on</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {matches?.length === 0 && (
        <p className="text-meta font-medium mt-2" style={{ color: 'var(--muted)' }}>No users match.</p>
      )}

      {failed && (
        <p className="mt-3 text-meta font-semibold rounded-xl px-3 py-2" style={{ color: 'var(--danger-text)', background: 'var(--danger-soft)' }}>{failed.message}</p>
      )}
    </section>
  )
}

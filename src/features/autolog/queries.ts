'use client'

import { useMutation, useQuery } from '@tanstack/react-query'
import { createClient } from '@/lib/supabase/client'
import { useInvalidateAppData } from '@/lib/query/invalidate'
import { FEATURES } from '@/lib/features'
import { useAppContext, useFeature } from '@/features/common/queries'
import type { Category } from '@/types'

export type AutologMode = 'auto' | 'ask'

export type AutologConnection = {
  group_id: string
  key_last4: string
  mode: AutologMode
  paused: boolean
  created_at: string
  last_received_at: string | null
  last_test_at: string | null
}

export type InboxItem = {
  id: string
  group_id: string
  merchant: string
  amount: number
  currency: string
  card: string | null
  paid_at: string
  status: 'pending' | 'logged' | 'dismissed'
  category_id: string | null
}

export type MerchantRule = {
  merchant_key: string
  merchant: string
  category_id: string
  categories: { name: string } | null
}

// Apple Pay auto-log only works on an iPhone: the Shortcuts Wallet
// automation that sends payments doesn't exist anywhere else.
export const isIPhone = () => typeof navigator !== 'undefined' && /iPhone/.test(navigator.userAgent)

export function useAutologEnabled() {
  return useFeature(FEATURES.applePayAutolog)
}

// The signed-in user's connection: null when not set up, undefined while loading.
export function useAutologConnection(options?: { poll?: boolean }) {
  const { user } = useAppContext()
  const enabled = useAutologEnabled()
  return useQuery({
    queryKey: ['autolog', 'connection', user?.id],
    queryFn: async (): Promise<AutologConnection | null> => {
      const { data, error } = await createClient()
        .from('autolog_connections')
        .select('group_id, key_last4, mode, paused, created_at, last_received_at, last_test_at')
        .eq('user_id', user!.id)
        .maybeSingle()
      if (error) throw error
      return data as AutologConnection | null
    },
    enabled: !!user && enabled,
    refetchInterval: options?.poll ? 2000 : false,
  })
}

// The user's payments waiting in To review, newest first.
export function useAutologInbox() {
  const { user } = useAppContext()
  const enabled = useAutologEnabled()
  return useQuery({
    queryKey: ['autolog', 'inbox', user?.id],
    queryFn: async (): Promise<InboxItem[]> => {
      const { data, error } = await createClient()
        .from('autolog_inbox')
        .select('id, group_id, merchant, amount, currency, card, paid_at, status, category_id')
        .eq('user_id', user!.id)
        .eq('status', 'pending')
        .order('paid_at', { ascending: false })
      if (error) throw error
      return ((data ?? []) as InboxItem[]).map(r => ({ ...r, amount: Number(r.amount) }))
    },
    enabled: !!user && enabled,
  })
}

export function useMerchantRules(groupId: string | undefined) {
  return useQuery({
    queryKey: ['autolog', 'rules', groupId],
    queryFn: async (): Promise<MerchantRule[]> => {
      const { data, error } = await createClient()
        .from('merchant_rules')
        .select('merchant_key, merchant, category_id, categories(name)')
        .eq('group_id', groupId!)
        .order('merchant')
      if (error) throw error
      return (data as unknown as MerchantRule[]) ?? []
    },
    enabled: !!groupId,
  })
}

// Every write refreshes the whole app cache: a review adds an expense that
// Home, History and budgets all show.
function useAutologMutation<V, R = void>(fn: (vars: V) => Promise<R>) {
  const invalidate = useInvalidateAppData()
  return useMutation({ mutationFn: fn, onSettled: invalidate })
}

async function rpc<R>(name: string, args?: Record<string, unknown>): Promise<R> {
  const { data, error } = await createClient().rpc(name, args)
  if (error) throw error
  return data as R
}

// Returns the new key. It can be shown again later with useRevealAutologKey.
export const useCreateAutologKey = () =>
  useAutologMutation((groupId: string) => rpc<string>('autolog_create_key', { p_group_id: groupId }))

// Reads the current key back so it can be copied again. The result stays in
// component state only, never the persisted query cache. null means the key
// was made before Huddle kept keys, so it can only be replaced.
export const useRevealAutologKey = () =>
  useMutation({ mutationFn: () => rpc<string | null>('autolog_reveal_key') })

export const useUpdateAutologSettings = () =>
  useAutologMutation((s: { mode?: AutologMode; paused?: boolean }) =>
    rpc('autolog_update_settings', { p_mode: s.mode ?? null, p_paused: s.paused ?? null }))

export const useDisconnectAutolog = () => useAutologMutation(() => rpc('autolog_disconnect'))

// amount: what a payment in another currency came to in AED.
export const useReviewInboxItem = () =>
  useAutologMutation((v: { id: string; categoryId: string; remember: boolean; amount?: number }) =>
    rpc<string>('autolog_review', { p_inbox_id: v.id, p_category_id: v.categoryId, p_remember: v.remember, p_amount: v.amount ?? null }))

// Categories of the group a payment goes to, which may not be the active one.
export function useGroupCategories(groupId: string | undefined) {
  return useQuery({
    queryKey: ['categories', groupId],
    queryFn: async (): Promise<Category[]> => {
      const { data, error } = await createClient()
        .from('categories')
        .select('*')
        .or(`group_id.is.null,group_id.eq.${groupId}`)
        .order('name')
      if (error) throw error
      return (data as unknown as Category[]) ?? []
    },
    enabled: !!groupId,
  })
}

export const useDismissInboxItem = () => useAutologMutation((id: string) => rpc('autolog_dismiss', { p_inbox_id: id }))

export const useUndoInboxItem = () => useAutologMutation((id: string) => rpc('autolog_undo', { p_inbox_id: id }))

export const useDeleteMerchantRule = () =>
  useAutologMutation(async (v: { groupId: string; merchantKey: string }) => {
    const { error } = await createClient()
      .from('merchant_rules')
      .delete()
      .eq('group_id', v.groupId)
      .eq('merchant_key', v.merchantKey)
    if (error) throw error
  })

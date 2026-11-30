'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createClient } from '@/lib/supabase/client'
import { useAppContext } from '@/features/common/queries'

export type AdminFlag = { key: string; description: string | null; enabled_for_all: boolean; user_count: number }
export type AdminFlagUser = { user_id: string; display_name: string; email: string | null; avatar_color: string; enabled: boolean }
export type AdminUserMatch = Omit<AdminFlagUser, 'enabled'>

// The RPCs check admin rights themselves; this only decides what the page shows.
export function useIsAppAdmin() {
  const { user } = useAppContext()
  return useQuery({
    queryKey: ['isAppAdmin', user?.id],
    queryFn: async () => {
      const { data, error } = await createClient().rpc('is_app_admin')
      if (error) throw error
      return data === true
    },
    enabled: !!user,
  })
}

export function useAdminFlags(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'flags'],
    queryFn: async (): Promise<AdminFlag[]> => {
      const { data, error } = await createClient().rpc('admin_list_flags')
      if (error) throw error
      return ((data ?? []) as AdminFlag[]).map(f => ({ ...f, user_count: Number(f.user_count) }))
    },
    enabled,
  })
}

export function useAdminFlagUsers(key: string) {
  return useQuery({
    queryKey: ['admin', 'flagUsers', key],
    queryFn: async (): Promise<AdminFlagUser[]> => {
      const { data, error } = await createClient().rpc('admin_list_flag_users', { p_key: key })
      if (error) throw error
      return (data ?? []) as AdminFlagUser[]
    },
  })
}

export function useAdminFindUsers(query: string) {
  const q = query.trim()
  return useQuery({
    queryKey: ['admin', 'findUsers', q],
    queryFn: async (): Promise<AdminUserMatch[]> => {
      const { data, error } = await createClient().rpc('admin_find_users', { p_query: q })
      if (error) throw error
      return (data ?? []) as AdminUserMatch[]
    },
    enabled: q.length >= 2,
    staleTime: 10_000,
  })
}

// After any change: refresh the admin lists and the signed-in user's own flags,
// so an admin testing on their own account sees the effect right away.
function useRefreshFlags() {
  const queryClient = useQueryClient()
  return () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['admin'] }),
    queryClient.invalidateQueries({ queryKey: ['features'] }),
  ])
}

export function useSetFlagGlobal() {
  const refresh = useRefreshFlags()
  return useMutation({
    mutationFn: async ({ key, enabled }: { key: string; enabled: boolean }) => {
      const { error } = await createClient().rpc('admin_set_flag_global', { p_key: key, p_enabled: enabled })
      if (error) throw error
    },
    onSettled: refresh,
  })
}

// enabled null removes the user's override.
export function useSetUserFlag() {
  const refresh = useRefreshFlags()
  return useMutation({
    mutationFn: async ({ key, userId, enabled }: { key: string; userId: string; enabled: boolean | null }) => {
      const { error } = await createClient().rpc('admin_set_user_flag', { p_user: userId, p_key: key, p_enabled: enabled })
      if (error) throw error
    },
    onSettled: refresh,
  })
}

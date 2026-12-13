'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { GoldPrice } from '@/lib/gold'
import type { DebtView } from './queries'

export const GOLD_PRICE_KEY = ['goldPrice'] as const

// The latest gold price from /api/gold-price, kept on the device (the query
// cache is persisted) so gold debts still show a value offline. When the
// server has no price, the last one this device saw is kept.
// Only fetched when the group has a gold debt.
export function useGoldPrice(debts: DebtView[] | undefined): GoldPrice | null | undefined {
  return useGoldPriceWhen(!!debts?.some(d => d.unit === 'gold'))
}

// The same price, fetched only while `enabled` (e.g. while adding a gold debt).
export function useGoldPriceWhen(enabled: boolean): GoldPrice | null | undefined {
  const queryClient = useQueryClient()
  const { data } = useQuery({
    queryKey: GOLD_PRICE_KEY,
    queryFn: async (): Promise<GoldPrice | null> => {
      const res = await fetch('/api/gold-price', { cache: 'no-store' })
      if (!res.ok) throw new Error(`Gold price: HTTP ${res.status}`)
      const body = await res.json() as { price: GoldPrice | null }
      return body.price ?? queryClient.getQueryData<GoldPrice | null>(GOLD_PRICE_KEY) ?? null
    },
    enabled,
    staleTime: 30 * 60 * 1000,
  })
  return enabled ? data : null
}

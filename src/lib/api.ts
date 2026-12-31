// Supabase data layer (TanStack Query hooks). Row Level Security guarantees each user only gets their own rows.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { Transaction, TxType } from '../domain/portfolio'
import { recFromRow, recToRow, type RecInput, type Recommendation } from '../domain/recommendations'
import type { RecDecision } from '../domain/portfolio'

function db() {
  if (!supabase) throw new Error('Supabase is not configured')
  return supabase
}

// ---------- recommendations ----------

export function useRecommendations() {
  return useQuery({
    queryKey: ['recommendations'],
    queryFn: async (): Promise<Recommendation[]> => {
      const { data, error } = await db().from('recommendations').select('*').order('rec_date', { ascending: false })
      if (error) throw error
      return (data ?? []).map(recFromRow)
    },
  })
}

export function useSaveRecommendation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: RecInput }) => {
      const row = recToRow(input)
      const { error } = id
        ? await db().from('recommendations').update(row).eq('id', id)
        : await db().from('recommendations').insert(row)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recommendations'] }),
  })
}

export function useImportRecommendations() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (inputs: RecInput[]) => {
      const { error } = await db().from('recommendations').insert(inputs.map(recToRow))
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recommendations'] }),
  })
}

export function useSetDecision() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: RecDecision }) => {
      const { error } = await db().from('recommendations').update({ decision }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recommendations'] }),
  })
}

export function useDeleteRecommendation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db().from('recommendations').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['recommendations'] })
      void qc.invalidateQueries({ queryKey: ['transactions'] })
    },
  })
}

// ---------- transactions (read-only here; add/edit/delete arrives in phase 4) ----------

export function useTransactions() {
  return useQuery({
    queryKey: ['transactions'],
    queryFn: async (): Promise<Transaction[]> => {
      const { data, error } = await db().from('transactions').select('*').order('trade_date', { ascending: true })
      if (error) throw error
      return (data ?? []).map(
        (r): Transaction => ({
          id: String(r.id),
          symbol: String(r.symbol),
          type: r.type as TxType,
          qty: Number(r.qty),
          price: Number(r.price),
          fees: Number(r.fees),
          date: String(r.trade_date),
          recId: (r.recommendation_id as string | null) ?? null,
          notes: (r.notes as string | null) ?? '',
        }),
      )
    },
  })
}

// ---------- settings ----------

export interface AppSettings {
  capital: number
  nearStopPct: number
  nearTargetPct: number
}
const DEFAULT_SETTINGS: AppSettings = { capital: 1_000_000, nearStopPct: 3, nearTargetPct: 3 }

export function useSettings() {
  return useQuery({
    queryKey: ['settings'],
    queryFn: async (): Promise<AppSettings> => {
      const { data, error } = await db().from('settings').select('*').maybeSingle()
      if (error) throw error
      if (!data) return DEFAULT_SETTINGS
      return {
        capital: Number(data.capital),
        nearStopPct: Number(data.near_stop_pct),
        nearTargetPct: Number(data.near_target_pct),
      }
    },
  })
}

// ---------- prices ----------

export interface PriceInfo {
  symbol: string
  price: number
  prevClose: number | null
  asOf: string | null
  source: 'yahoo' | 'manual'
}

/** Shared feed prices, overridden by the user's manual prices where set. Keyed by symbol. */
export function usePrices() {
  return useQuery({
    queryKey: ['prices'],
    queryFn: async (): Promise<Record<string, PriceInfo>> => {
      const [feed, manual] = await Promise.all([
        db().from('price_cache').select('*'),
        db().from('manual_prices').select('*'),
      ])
      if (feed.error) throw feed.error
      if (manual.error) throw manual.error
      const out: Record<string, PriceInfo> = {}
      for (const r of feed.data ?? []) {
        out[String(r.symbol)] = {
          symbol: String(r.symbol),
          price: Number(r.last_price),
          prevClose: r.prev_close == null ? null : Number(r.prev_close),
          asOf: String(r.as_of),
          source: 'yahoo',
        }
      }
      for (const r of manual.data ?? []) {
        const prev = out[String(r.symbol)]
        out[String(r.symbol)] = {
          symbol: String(r.symbol),
          price: Number(r.price),
          prevClose: prev?.prevClose ?? null,
          asOf: String(r.updated_at),
          source: 'manual',
        }
      }
      return out
    },
  })
}

/** Asks the `prices` Edge Function to fetch fresh Yahoo prices into price_cache. */
export function useRefreshPrices() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (symbols: { symbol: string; exchange: string }[]) => {
      if (!symbols.length) return { errors: [] as { symbol: string; error: string }[] }
      const { data, error } = await db().functions.invoke('prices', { body: { symbols } })
      if (error) throw error
      return { errors: ((data as { errors?: { symbol: string; error: string }[] })?.errors ?? []) }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['prices'] }),
  })
}

export function useSetManualPrice() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ symbol, price }: { symbol: string; price: number }) => {
      const { error } = await db()
        .from('manual_prices')
        .upsert({ symbol, price, updated_at: new Date().toISOString() }, { onConflict: 'user_id,symbol' })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['prices'] }),
  })
}

export function useClearManualPrice() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (symbol: string) => {
      const { error } = await db().from('manual_prices').delete().eq('symbol', symbol)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['prices'] }),
  })
}

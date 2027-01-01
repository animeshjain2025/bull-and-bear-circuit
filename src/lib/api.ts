// Firestore data layer (TanStack Query hooks). Everything a user owns lives under users/{uid}/…;
// shared market prices live in prices/{symbol} and are written only by the on-demand GitHub Action.
// Security rules (firestore.rules) restrict each user to their own subtree.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
  addDoc,
} from 'firebase/firestore'
import { auth, db } from './firebase'
import type { RecDecision, Transaction, TxType } from '../domain/portfolio'
import { recFromDoc, recToDoc, type RecInput, type Recommendation } from '../domain/recommendations'
import type { TargetUpdate } from '../domain/targets'
import { researchFromDoc, type ResearchDoc } from '../domain/research'

function ctx() {
  if (!db || !auth) throw new Error('Firebase is not configured')
  const user = auth.currentUser
  if (!user) throw new Error('Not signed in')
  return { db, uid: user.uid }
}
const userCol = (name: string) => {
  const { db: d, uid } = ctx()
  return collection(d, 'users', uid, name)
}
const userDoc = (name: string, id: string) => {
  const { db: d, uid } = ctx()
  return doc(d, 'users', uid, name, id)
}

// ---------- recommendations ----------

export function useRecommendations() {
  return useQuery({
    queryKey: ['recommendations'],
    queryFn: async (): Promise<Recommendation[]> => {
      const snap = await getDocs(query(userCol('recommendations'), orderBy('recDate', 'desc')))
      return snap.docs.map((d) => recFromDoc(d.id, d.data()))
    },
  })
}

export function useSaveRecommendation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: RecInput }) => {
      if (id) await updateDoc(userDoc('recommendations', id), { ...recToDoc(input), updatedAt: Date.now() })
      else await addDoc(userCol('recommendations'), { ...recToDoc(input), decision: 'pending', notes: '', createdAt: Date.now() })
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recommendations'] }),
  })
}

export function useImportRecommendations() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (inputs: RecInput[]) => {
      const { db: d } = ctx()
      const col = userCol('recommendations')
      for (let i = 0; i < inputs.length; i += 400) {
        const batch = writeBatch(d)
        for (const r of inputs.slice(i, i + 400)) {
          batch.set(doc(col), { ...recToDoc(r), decision: r.decision ?? 'pending', notes: '', createdAt: Date.now() })
        }
        await batch.commit()
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recommendations'] }),
  })
}

/** Sets only targetLow/targetHigh on existing recommendations (nothing else is touched). */
export function useUpdateTargets() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (updates: TargetUpdate[]) => {
      const { db: d } = ctx()
      for (let i = 0; i < updates.length; i += 400) {
        const batch = writeBatch(d)
        for (const u of updates.slice(i, i + 400)) {
          batch.update(userDoc('recommendations', u.recId), { targetLow: u.targetLow, targetHigh: u.targetHigh, updatedAt: Date.now() })
        }
        await batch.commit()
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recommendations'] }),
  })
}

export function useSetDecision() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: RecDecision }) => {
      await updateDoc(userDoc('recommendations', id), { decision, updatedAt: Date.now() })
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recommendations'] }),
  })
}

export function useDeleteRecommendation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      // Trades are kept; their link to the deleted recommendation is simply ignored.
      await deleteDoc(userDoc('recommendations', id))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recommendations'] }),
  })
}

// ---------- transactions ----------

export function useTransactions() {
  return useQuery({
    queryKey: ['transactions'],
    queryFn: async (): Promise<Transaction[]> => {
      const snap = await getDocs(query(userCol('transactions'), orderBy('date', 'asc')))
      return snap.docs.map((d): Transaction => {
        const t = d.data()
        return {
          id: d.id,
          symbol: String(t.symbol),
          type: t.type as TxType,
          qty: Number(t.qty),
          price: Number(t.price),
          fees: Number(t.fees ?? 0),
          date: String(t.date),
          recId: (t.recId as string | null | undefined) ?? null,
          notes: (t.notes as string | undefined) ?? '',
        }
      })
    },
  })
}

export interface TradeDoc {
  symbol: string
  exchange: 'NSE' | 'BSE'
  type: TxType
  qty: number
  price: number
  fees: number
  date: string
  recId: string | null
  notes: string
}

/** Adds (no id) or replaces (id) a trade. A BUY linked to a pending recommendation marks it as taken. */
export function useSaveTransaction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, trade, markTaken }: { id?: string; trade: TradeDoc; markTaken?: boolean }) => {
      if (id) await updateDoc(userDoc('transactions', id), { ...trade, updatedAt: Date.now() })
      else await addDoc(userCol('transactions'), { ...trade, createdAt: Date.now() })
      if (markTaken && trade.recId) {
        await updateDoc(userDoc('recommendations', trade.recId), { decision: 'taken', updatedAt: Date.now() })
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['transactions'] })
      void qc.invalidateQueries({ queryKey: ['recommendations'] })
      void qc.invalidateQueries({ queryKey: ['prices'] })
    },
  })
}

export function useDeleteTransaction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      await deleteDoc(userDoc('transactions', id))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['transactions'] }),
  })
}

// ---------- research ----------

/** Shared research document written by the "Update research" GitHub Action; null until it has run for the symbol. */
export function useResearch(symbol: string) {
  return useQuery({
    queryKey: ['research', symbol],
    queryFn: async (): Promise<ResearchDoc | null> => {
      const { db: d } = ctx()
      const snap = await getDoc(doc(d, 'research', symbol))
      return snap.exists() ? researchFromDoc(snap.data()) : null
    },
  })
}

/** The investor's own overview text for a stock (private, under users/{uid}). */
export function useResearchNote(symbol: string) {
  return useQuery({
    queryKey: ['researchNote', symbol],
    queryFn: async (): Promise<{ overview: string }> => {
      const snap = await getDoc(userDoc('researchNotes', symbol))
      return { overview: snap.exists() ? String(snap.data().overview ?? '') : '' }
    },
  })
}

export function useSaveOverview() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ symbol, overview }: { symbol: string; overview: string }) => {
      await setDoc(userDoc('researchNotes', symbol), { overview, updatedAt: Date.now() }, { merge: true })
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['researchNote', v.symbol] }),
  })
}

export function useImportOverviews() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (rows: { symbol: string; overview: string }[]) => {
      const { db: d } = ctx()
      for (let i = 0; i < rows.length; i += 400) {
        const batch = writeBatch(d)
        for (const r of rows.slice(i, i + 400)) {
          batch.set(userDoc('researchNotes', r.symbol), { overview: r.overview, updatedAt: Date.now() }, { merge: true })
        }
        await batch.commit()
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['researchNote'] }),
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
      const snap = await getDoc(userDoc('settings', 'main'))
      if (!snap.exists()) return DEFAULT_SETTINGS
      const d = snap.data()
      return {
        capital: Number(d.capital ?? DEFAULT_SETTINGS.capital),
        nearStopPct: Number(d.nearStopPct ?? DEFAULT_SETTINGS.nearStopPct),
        nearTargetPct: Number(d.nearTargetPct ?? DEFAULT_SETTINGS.nearTargetPct),
      }
    },
  })
}

export function useSaveSettings() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (s: AppSettings) => {
      await setDoc(userDoc('settings', 'main'), s)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['settings'] }),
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

/** Shared feed prices (prices/{symbol}), overridden by the user's manual prices where set. Keyed by symbol. */
export function usePrices() {
  return useQuery({
    queryKey: ['prices'],
    queryFn: async (): Promise<Record<string, PriceInfo>> => {
      const { db: d } = ctx()
      const [feed, manual] = await Promise.all([getDocs(collection(d, 'prices')), getDocs(userCol('manualPrices'))])
      const out: Record<string, PriceInfo> = {}
      feed.forEach((s) => {
        const p = s.data()
        out[s.id] = {
          symbol: s.id,
          price: Number(p.lastPrice),
          prevClose: p.prevClose == null ? null : Number(p.prevClose),
          asOf: (p.asOf as string | undefined) ?? null,
          source: 'yahoo',
        }
      })
      manual.forEach((s) => {
        const p = s.data()
        out[s.id] = {
          symbol: s.id,
          price: Number(p.price),
          prevClose: out[s.id]?.prevClose ?? null,
          asOf: (p.updatedAt as string | undefined) ?? null,
          source: 'manual',
        }
      })
      return out
    },
  })
}

/**
 * Prices are fetched by an on-demand GitHub Action (.github/workflows/prices.yml) into Firestore.
 * "Refresh" simply re-reads the latest cached prices.
 */
export function useRefreshPrices() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (_symbols: { symbol: string; exchange: string }[]) => {
      await qc.invalidateQueries({ queryKey: ['prices'] })
      return { errors: [] as { symbol: string; error: string }[] }
    },
  })
}

export function useSetManualPrice() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ symbol, price }: { symbol: string; price: number }) => {
      await setDoc(userDoc('manualPrices', symbol), { price, updatedAt: new Date().toISOString() })
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['prices'] }),
  })
}

export function useClearManualPrice() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (symbol: string) => {
      await deleteDoc(userDoc('manualPrices', symbol))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['prices'] }),
  })
}

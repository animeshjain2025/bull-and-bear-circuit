import type { RecStatusKey } from '../domain/portfolio'

type Tone = 'pos' | 'neg' | 'warn' | 'info' | 'mute'

export const STATUS_META: Record<RecStatusKey, { label: string; icon: string; tone: Tone }> = {
  stop_hit: { label: 'Stop loss hit', icon: '🔴', tone: 'neg' },
  target_hit: { label: 'In target range', icon: '🎯', tone: 'pos' },
  near_stop: { label: 'Near stop loss', icon: '🟠', tone: 'warn' },
  bought: { label: 'Bought', icon: '🔵', tone: 'info' },
  closed: { label: 'Closed', icon: '⚫', tone: 'mute' },
  dismissed: { label: 'Skipped', icon: '⚪', tone: 'mute' },
  expired: { label: 'Expired', icon: '⌛', tone: 'mute' },
  below_stop: { label: 'Below stop loss', icon: '🔴', tone: 'neg' },
  buy_zone: { label: 'In buy zone', icon: '🟢', tone: 'pos' },
  watching: { label: 'Watching', icon: '⚪', tone: 'mute' },
}

const TONE_CLASS: Record<Tone, string> = {
  pos: 'bg-emerald-50 text-emerald-700',
  neg: 'bg-red-50 text-red-700',
  warn: 'bg-amber-50 text-amber-700',
  info: 'bg-blue-50 text-blue-700',
  mute: 'bg-slate-100 text-slate-600',
}

export default function StatusPill({ status }: { status: RecStatusKey }) {
  const m = STATUS_META[status]
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE_CLASS[m.tone]}`}>
      {m.icon} {m.label}
    </span>
  )
}

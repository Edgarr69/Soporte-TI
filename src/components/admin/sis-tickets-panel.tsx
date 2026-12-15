'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { Calendar, Monitor } from 'lucide-react'
import { cn, formatDate } from '@/lib/utils'
import {
  STATUS_LABELS, STATUS_COLORS, PRIORITY_LABELS, PRIORITY_COLORS,
  type TicketStatus, type Priority,
} from '@/lib/types'
import type { SisSearchRow } from '@/lib/sistemas-search'
import { InfiniteListPanel, FilterChip, FilterDivider } from '@/components/shared/infinite-list-panel'
import { useInfiniteList, useDebounced, useSyncSearchParams } from '@/components/shared/use-infinite-list'
import { Highlight, cleanQuery, snippetAround } from '@/components/shared/highlight'

const STATUS_OPTIONS = [
  { value: '', label: 'Todos' },
  ...(Object.keys(STATUS_LABELS) as TicketStatus[]).map((s) => ({ value: s, label: STATUS_LABELS[s] })),
]

const PRIORITY_OPTIONS = [
  { value: '', label: 'Toda prioridad' },
  ...(['critica', 'alta', 'media', 'baja'] as Priority[]).map((p) => ({ value: p, label: PRIORITY_LABELS[p] })),
]

const DATE_INPUT =
  'rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 text-sm px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500'

export interface SisTicketsFilters {
  from: string     // YYYY-MM-DD (fecha_reporte)
  to: string
  status: string
  priority: string
  q: string
}

/**
 * Tickets de Sistemas (admin) sobre el panel compartido InfiniteListPanel:
 * rango de fechas, estado/prioridad, buscador resaltado (en toda la base,
 * no solo en la página) y scroll infinito vía GET /api/sistemas/tickets.
 */
export function SisTicketsPanel({ initial, today }: { initial: SisTicketsFilters; today: string }) {
  const [from,     setFrom]     = useState(initial.from)
  const [to,       setTo]       = useState(initial.to)
  const [status,   setStatus]   = useState(initial.status)
  const [priority, setPriority] = useState(initial.priority)
  const [input,    setInput]    = useState(initial.q)
  const q = useDebounced(input.trim())

  const params = { from, to, status, priority, q }
  useSyncSearchParams(params)
  const list = useInfiniteList<SisSearchRow>('/api/sistemas/tickets', params)
  const hl = cleanQuery(q)

  function handleFrom(val: string) {
    if (!val) return
    setFrom(val)
    if (val > to) setTo(val)
  }

  function handleTo(val: string) {
    if (val && val >= from) setTo(val)
  }

  return (
    <InfiniteListPanel
      list={list}
      icon={<Monitor className="h-5 w-5" />}
      title="Tickets de Sistemas"
      subtitle={<>{formatDate(from)} — {formatDate(to)}</>}
      headerRight={
        <>
          <Calendar className="h-4 w-4 text-zinc-400 shrink-0" />
          <input type="date" value={from} max={today} onChange={(e) => handleFrom(e.target.value)} className={DATE_INPUT} aria-label="Desde" />
          <span className="text-zinc-400 text-sm select-none">—</span>
          <input type="date" value={to} min={from} max={today} onChange={(e) => handleTo(e.target.value)} className={DATE_INPUT} aria-label="Hasta" />
        </>
      }
      search={{ value: input, onChange: setInput, placeholder: 'Buscar por folio o palabra clave (descripción, usuario, departamento)…' }}
      filters={
        <>
          {STATUS_OPTIONS.map((o) => (
            <FilterChip key={o.value} active={status === o.value} onClick={() => setStatus(o.value)}>{o.label}</FilterChip>
          ))}
          <FilterDivider />
          {PRIORITY_OPTIONS.map((o) => (
            <FilterChip key={o.value} tone="indigo" active={priority === o.value} onClick={() => setPriority(o.value)}>{o.label}</FilterChip>
          ))}
        </>
      }
      emptyText="Sin tickets con estos filtros."
    >
      {list.rows.map((t) => (
        <Link
          key={t.id}
          href={`/admin/sistemas/tickets/${t.id}`}
          className="block rounded-xl border border-zinc-200 dark:border-zinc-800 px-4 py-3 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-mono text-zinc-400"><Highlight text={t.folio} q={hl} /></span>
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                  <Highlight text={t.user?.full_name ?? t.user?.email ?? '—'} q={hl} />
                </span>
                <span className="text-xs text-zinc-400"><Highlight text={t.department?.name ?? 'Sin depto.'} q={hl} /></span>
                {t.is_reopened && (
                  <Badge variant="outline" className="text-xs border-purple-300 text-purple-600">Reabierto</Badge>
                )}
              </div>
              <p className="mt-0.5 text-xs text-zinc-500">
                {t.ticket_categories?.name}{t.ticket_subcategories?.name ? ` · ${t.ticket_subcategories.name}` : ''}
              </p>
              {t.description && (
                <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300 line-clamp-2">
                  <Highlight text={snippetAround(t.description, hl)} q={hl} />
                </p>
              )}
              <p className="mt-0.5 text-xs text-zinc-400">Reporte: {formatDate(t.fecha_reporte)}</p>
            </div>
            <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
              <Badge className={cn('text-xs', PRIORITY_COLORS[t.priority as Priority])}>
                {PRIORITY_LABELS[t.priority as Priority] ?? t.priority}
              </Badge>
              <Badge className={cn('text-xs', STATUS_COLORS[t.status as TicketStatus])}>
                {STATUS_LABELS[t.status as TicketStatus] ?? t.status}
              </Badge>
            </div>
          </div>
        </Link>
      ))}
    </InfiniteListPanel>
  )
}

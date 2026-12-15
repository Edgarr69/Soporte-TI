'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { Calendar, ShieldCheck } from 'lucide-react'
import { cn, formatDate, formatRelative } from '@/lib/utils'
import {
  SEGURIDAD_STATUS_LABELS, SEGURIDAD_STATUS_COLORS,
  NIVEL_RIESGO_LABELS, NIVEL_RIESGO_COLORS,
  type SeguridadStatus, type NivelRiesgo,
} from '@/lib/types'
import type { SegSearchRow } from '@/lib/seguridad-search'
import { InfiniteListPanel, FilterChip, FilterDivider } from '@/components/shared/infinite-list-panel'
import { useInfiniteList, useDebounced, useSyncSearchParams } from '@/components/shared/use-infinite-list'
import { Highlight, cleanQuery, snippetAround } from '@/components/shared/highlight'

const STATUS_OPTIONS = [
  { value: '',            label: 'Todos' },
  { value: 'abiertos',    label: 'Abiertos' },
  { value: 'pendiente',   label: 'Pendiente' },
  { value: 'en_revision', label: 'En revisión' },
  { value: 'en_proceso',  label: 'En atención' },
  { value: 'terminado',   label: 'Atendido' },
  { value: 'cancelado',   label: 'Cancelado' },
]

const RIESGO_OPTIONS = [
  { value: '',        label: 'Todo riesgo' },
  { value: 'critico', label: 'Crítico' },
  { value: 'alto',    label: 'Alto' },
  { value: 'medio',   label: 'Medio' },
  { value: 'bajo',    label: 'Bajo' },
]

const ABIERTOS = ['pendiente', 'en_revision', 'en_proceso']

const DATE_INPUT =
  'rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 text-sm px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500'

export interface SegReportesFilters {
  from: string     // YYYY-MM-DD (fecha_reporte)
  to: string
  status: string
  riesgo: string
  q: string
}

/**
 * Reportes de Seguridad e Higiene (admin) sobre el panel compartido
 * InfiniteListPanel: rango de fechas, estado/riesgo, buscador resaltado y
 * scroll infinito vía GET /api/seguridad/reportes.
 */
export function SegReportesPanel({ initial, today }: { initial: SegReportesFilters; today: string }) {
  const [from,   setFrom]   = useState(initial.from)
  const [to,     setTo]     = useState(initial.to)
  const [status, setStatus] = useState(initial.status)
  const [riesgo, setRiesgo] = useState(initial.riesgo)
  const [input,  setInput]  = useState(initial.q)
  const q = useDebounced(input.trim())

  const params = { from, to, status, riesgo, q }
  useSyncSearchParams(params)
  const list = useInfiniteList<SegSearchRow>('/api/seguridad/reportes', params)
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
      icon={<ShieldCheck className="h-5 w-5" />}
      title="Reportes de seguridad e higiene"
      subtitle={<>{formatDate(from)} — {formatDate(to)}</>}
      headerRight={
        <>
          <Calendar className="h-4 w-4 text-zinc-400 shrink-0" />
          <input type="date" value={from} max={today} onChange={(e) => handleFrom(e.target.value)} className={DATE_INPUT} aria-label="Desde" />
          <span className="text-zinc-400 text-sm select-none">—</span>
          <input type="date" value={to} min={from} max={today} onChange={(e) => handleTo(e.target.value)} className={DATE_INPUT} aria-label="Hasta" />
        </>
      }
      search={{ value: input, onChange: setInput, placeholder: 'Buscar por folio o palabra clave (descripción, ubicación, categoría, área)…' }}
      filters={
        <>
          {STATUS_OPTIONS.map((o) => (
            <FilterChip key={o.value} active={status === o.value} onClick={() => setStatus(o.value)}>{o.label}</FilterChip>
          ))}
          <FilterDivider />
          {RIESGO_OPTIONS.map((o) => (
            <FilterChip key={o.value} tone="indigo" active={riesgo === o.value} onClick={() => setRiesgo(o.value)}>{o.label}</FilterChip>
          ))}
        </>
      }
      emptyText="Sin reportes con estos filtros."
    >
      {list.rows.map((t) => (
        <Link
          key={t.id}
          href={`/admin/seguridad/tickets/${t.id}`}
          className={cn(
            'block rounded-xl border border-zinc-200 dark:border-zinc-800 px-4 py-3 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors',
            t.nivel_riesgo === 'critico' && ABIERTOS.includes(t.status) && 'border-l-4 border-l-red-600 dark:border-l-red-600',
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-mono text-zinc-400"><Highlight text={t.folio ?? '—'} q={hl} /></span>
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-50 truncate">
                  <Highlight text={t.category_name_snapshot ?? 'Sin categoría'} q={hl} />
                </span>
              </div>
              {t.descripcion && (
                <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300 line-clamp-2">
                  <Highlight text={snippetAround(t.descripcion, hl)} q={hl} />
                </p>
              )}
              <p className="mt-0.5 text-xs text-zinc-500 truncate">
                <Highlight text={t.area_name_snapshot ?? '—'} q={hl} /> · <Highlight text={t.ubicacion} q={hl} />
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">
                {t.user?.full_name ?? t.user?.email ?? '—'}
                {t.department_name_snapshot ? ` · ${t.department_name_snapshot}` : ''}
                {' · '}Reporte: {formatDate(t.fecha_reporte)}
                {' · '}{formatRelative(t.created_at)}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
              <Badge className={cn('text-xs', SEGURIDAD_STATUS_COLORS[t.status as SeguridadStatus])}>
                {SEGURIDAD_STATUS_LABELS[t.status as SeguridadStatus] ?? t.status}
              </Badge>
              <Badge className={cn('text-xs', NIVEL_RIESGO_COLORS[t.nivel_riesgo as NivelRiesgo])}>
                {NIVEL_RIESGO_LABELS[t.nivel_riesgo as NivelRiesgo] ?? t.nivel_riesgo}
              </Badge>
            </div>
          </div>
        </Link>
      ))}
    </InfiniteListPanel>
  )
}

'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { Calendar, ClipboardList } from 'lucide-react'
import { cn, formatDate, formatRelative } from '@/lib/utils'
import {
  MAINTENANCE_STATUS_LABELS, MAINTENANCE_STATUS_COLORS, MAINTENANCE_TYPE_LABELS,
  type MaintenanceStatus, type MaintenanceType,
} from '@/lib/types'
import type { MantSearchRow } from '@/lib/maintenance-search'
import { InfiniteListPanel, FilterChip, FilterDivider } from '@/components/shared/infinite-list-panel'
import { useInfiniteList, useDebounced, useSyncSearchParams } from '@/components/shared/use-infinite-list'
import { Highlight, cleanQuery, snippetAround } from '@/components/shared/highlight'

const STATUS_OPTIONS = [
  { value: '',            label: 'Todos' },
  { value: 'pendiente',   label: 'Pendiente' },
  { value: 'en_revision', label: 'En revisión' },
  { value: 'asignado',    label: 'Asignado' },
  { value: 'en_proceso',  label: 'En proceso' },
  { value: 'terminado',   label: 'Terminado' },
  { value: 'cancelado',   label: 'Cancelado' },
]

const TYPE_OPTIONS = [
  { value: '',           label: 'Todos los tipos' },
  { value: 'general',    label: 'General' },
  { value: 'maquinaria', label: 'Maquinaria' },
]

const DATE_INPUT =
  'rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 text-sm px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500'

export interface MantSolicitudesFilters {
  from: string     // YYYY-MM-DD (fecha_solicitud)
  to: string
  status: string
  type: string
  q: string
}

/**
 * Solicitudes de mantenimiento (admin) sobre el panel compartido
 * InfiniteListPanel: rango de fechas, estado/tipo, buscador resaltado y
 * scroll infinito vía GET /api/mantenimiento/solicitudes.
 */
export function MantSolicitudesPanel({ initial, today }: { initial: MantSolicitudesFilters; today: string }) {
  const [from,   setFrom]   = useState(initial.from)
  const [to,     setTo]     = useState(initial.to)
  const [status, setStatus] = useState(initial.status)
  const [type,   setType]   = useState(initial.type)
  const [input,  setInput]  = useState(initial.q)
  const q = useDebounced(input.trim())

  const params = { from, to, status, type, q }
  useSyncSearchParams(params)
  const list = useInfiniteList<MantSearchRow>('/api/mantenimiento/solicitudes', params)
  // Se resalta la búsqueda que produjo la lista mostrada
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
      icon={<ClipboardList className="h-5 w-5" />}
      title="Solicitudes de mantenimiento"
      subtitle={<>{formatDate(from)} — {formatDate(to)}</>}
      headerRight={
        <>
          <Calendar className="h-4 w-4 text-zinc-400 shrink-0" />
          <input type="date" value={from} max={today} onChange={(e) => handleFrom(e.target.value)} className={DATE_INPUT} aria-label="Desde" />
          <span className="text-zinc-400 text-sm select-none">—</span>
          <input type="date" value={to} min={from} max={today} onChange={(e) => handleTo(e.target.value)} className={DATE_INPUT} aria-label="Hasta" />
        </>
      }
      search={{ value: input, onChange: setInput, placeholder: 'Buscar por folio o palabra clave (servicio, descripción)…' }}
      filters={
        <>
          {STATUS_OPTIONS.map((o) => (
            <FilterChip key={o.value} active={status === o.value} onClick={() => setStatus(o.value)}>{o.label}</FilterChip>
          ))}
          <FilterDivider />
          {TYPE_OPTIONS.map((o) => (
            <FilterChip key={o.value} tone="indigo" active={type === o.value} onClick={() => setType(o.value)}>{o.label}</FilterChip>
          ))}
        </>
      }
      emptyText="Sin solicitudes con estos filtros."
    >
      {list.rows.map((t) => (
        <Link
          key={t.id}
          href={`/admin/mantenimiento/tickets/${t.id}`}
          className="block rounded-xl border border-zinc-200 dark:border-zinc-800 px-4 py-3 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-mono text-zinc-400"><Highlight text={t.folio} q={hl} /></span>
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-50 truncate"><Highlight text={t.servicio} q={hl} /></span>
              </div>
              {t.descripcion && (
                <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300 line-clamp-2">
                  <Highlight text={snippetAround(t.descripcion, hl)} q={hl} />
                </p>
              )}
              <p className="mt-0.5 text-xs text-zinc-500">
                {t.user?.full_name ?? t.user?.email ?? '—'}
                {' · '}{t.department_name_snapshot ?? '—'}
                {t.area_name_snapshot ? ` · ${t.area_name_snapshot}` : ''}
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">
                Solicitud: {formatDate(t.fecha_solicitud)}
                {t.tecnico_nombre_snapshot ? ` · Técnico: ${t.tecnico_nombre_snapshot}` : ''}
                {' · '}{formatRelative(t.updated_at)}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
              <Badge className={cn('text-xs', MAINTENANCE_STATUS_COLORS[t.status as MaintenanceStatus])}>
                {MAINTENANCE_STATUS_LABELS[t.status as MaintenanceStatus]}
              </Badge>
              <Badge variant="outline" className="text-xs">
                {MAINTENANCE_TYPE_LABELS[t.type as MaintenanceType]}
              </Badge>
              {t.seguridad_ticket_id && (
                <Badge className="text-xs bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                  Para Seguridad e Higiene
                </Badge>
              )}
            </div>
          </div>
        </Link>
      ))}
    </InfiniteListPanel>
  )
}

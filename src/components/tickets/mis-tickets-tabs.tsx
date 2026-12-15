'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { Ticket } from 'lucide-react'
import {
  STATUS_LABELS, STATUS_COLORS, PRIORITY_LABELS, PRIORITY_COLORS,
  MAINTENANCE_STATUS_LABELS, MAINTENANCE_STATUS_COLORS,
  SEGURIDAD_STATUS_LABELS, SEGURIDAD_STATUS_COLORS,
  NIVEL_RIESGO_LABELS, NIVEL_RIESGO_COLORS,
  type TicketStatus, type Priority, type MaintenanceStatus,
  type SeguridadStatus, type NivelRiesgo,
} from '@/lib/types'
import { formatDate, cn } from '@/lib/utils'
import { LinkButton } from '@/components/ui/link-button'
import type {
  MisTicketsTab, MisTicketRow, MisSysRow, MisMaintRow, MisSegRow,
} from '@/lib/mis-listas-search'
import { InfiniteListPanel, FilterChip } from '@/components/shared/infinite-list-panel'
import { useInfiniteList, useDebounced, useSyncSearchParams } from '@/components/shared/use-infinite-list'
import { Highlight, cleanQuery, snippetAround } from '@/components/shared/highlight'

const TAB_INFO: Record<MisTicketsTab, { label: string; nuevo: { href: string; label: string }; empty: string; placeholder: string }> = {
  sistemas:   { label: 'Sistemas',      nuevo: { href: '/tickets/nuevo', label: '+ Nuevo ticket' },                          empty: 'No tienes tickets de sistemas.',              placeholder: 'Buscar por folio o palabra clave…' },
  general:    { label: 'Mant. General', nuevo: { href: '/mantenimiento/nuevo?tipo=general', label: '+ Nueva solicitud' },    empty: 'No tienes solicitudes de mantenimiento general.', placeholder: 'Buscar por folio, servicio o descripción…' },
  maquinaria: { label: 'Maquinaria',    nuevo: { href: '/mantenimiento/nuevo?tipo=maquinaria', label: '+ Nueva solicitud' }, empty: 'No tienes solicitudes de maquinaria.',        placeholder: 'Buscar por folio, servicio o descripción…' },
  seguridad:  { label: 'Seguridad',     nuevo: { href: '/seguridad/nuevo', label: '+ Nuevo reporte' },                       empty: 'No tienes reportes de seguridad e higiene.',  placeholder: 'Buscar por folio, descripción, ubicación o categoría…' },
}

const ROW = 'block rounded-xl border border-zinc-200 dark:border-zinc-800 px-4 py-3 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500'

interface Props {
  initial: { tab: MisTicketsTab; q: string }
  counts: Record<MisTicketsTab, number>
  canMaquinaria?: boolean
}

/**
 * "Mis tickets" del usuario sobre el panel compartido: un chip por módulo
 * (con su total), buscador resaltado y scroll infinito vía GET /api/mis-tickets.
 */
export function MisTicketsTabs({ initial, counts, canMaquinaria = true }: Props) {
  const tabs = (Object.keys(TAB_INFO) as MisTicketsTab[]).filter((t) => canMaquinaria || t !== 'maquinaria')
  const [tab,   setTab]   = useState<MisTicketsTab>(tabs.includes(initial.tab) ? initial.tab : 'sistemas')
  const [input, setInput] = useState(initial.q)
  const q = useDebounced(input.trim())

  const params = { tab, q }
  useSyncSearchParams(params)
  const list = useInfiniteList<MisTicketRow>('/api/mis-tickets', params)
  const hl   = cleanQuery(q)
  const info = TAB_INFO[tab]

  return (
    <InfiniteListPanel
      list={list}
      className="h-[calc(100dvh-15rem)] lg:h-[calc(100dvh-10rem)]"
      icon={<Ticket className="h-5 w-5" />}
      title="Mis tickets"
      subtitle={info.label}
      headerRight={<LinkButton href={info.nuevo.href} size="sm">{info.nuevo.label}</LinkButton>}
      search={{ value: input, onChange: setInput, placeholder: info.placeholder }}
      filters={tabs.map((t) => (
        <FilterChip key={t} active={tab === t} onClick={() => setTab(t)}>
          {TAB_INFO[t].label} · {counts[t]}
        </FilterChip>
      ))}
      emptyText={q ? 'Sin coincidencias.' : info.empty}
    >
      {list.rows.map((row) =>
        tab === 'sistemas'  ? <SysItem   key={row.id} t={row as MisSysRow}   hl={hl} /> :
        tab === 'seguridad' ? <SegItem   key={row.id} t={row as MisSegRow}   hl={hl} /> :
                              <MaintItem key={row.id} t={row as MisMaintRow} hl={hl} />,
      )}
    </InfiniteListPanel>
  )
}

function SysItem({ t, hl }: { t: MisSysRow; hl: string }) {
  return (
    <Link href={`/tickets/${t.id}`} className={ROW}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-mono text-zinc-400"><Highlight text={t.folio} q={hl} /></span>
            <span className="text-sm font-semibold truncate">
              {t.ticket_categories?.name ?? '—'}{t.ticket_subcategories?.name ? ` · ${t.ticket_subcategories.name}` : ''}
            </span>
            {t.is_reopened && (
              <Badge variant="outline" className="text-xs border-purple-300 text-purple-600">Reabierto</Badge>
            )}
          </div>
          <p className="text-xs text-zinc-500 mt-0.5 line-clamp-2"><Highlight text={snippetAround(t.description ?? '', hl)} q={hl} /></p>
          <p className="text-xs text-zinc-400 mt-0.5">{formatDate(t.created_at)}</p>
        </div>
        <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
          <Badge className={cn('text-xs', STATUS_COLORS[t.status as TicketStatus])}>
            {STATUS_LABELS[t.status as TicketStatus] ?? t.status}
          </Badge>
          <Badge className={cn('text-xs', PRIORITY_COLORS[t.priority as Priority])}>
            {PRIORITY_LABELS[t.priority as Priority] ?? t.priority}
          </Badge>
        </div>
      </div>
    </Link>
  )
}

function MaintItem({ t, hl }: { t: MisMaintRow; hl: string }) {
  return (
    <Link href={`/mantenimiento/${t.id}`} className={ROW}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-zinc-400"><Highlight text={t.folio} q={hl} /></span>
            <span className="text-sm font-semibold truncate"><Highlight text={t.servicio} q={hl} /></span>
          </div>
          <p className="text-xs text-zinc-500 mt-0.5 line-clamp-2"><Highlight text={snippetAround(t.descripcion ?? '', hl)} q={hl} /></p>
          <p className="text-xs text-zinc-400 mt-0.5">
            Encargado: {t.encargado_nombre ?? '—'} · {formatDate(t.created_at)}
          </p>
        </div>
        <Badge className={cn('text-xs flex-shrink-0', MAINTENANCE_STATUS_COLORS[t.status as MaintenanceStatus])}>
          {MAINTENANCE_STATUS_LABELS[t.status as MaintenanceStatus] ?? t.status}
        </Badge>
      </div>
    </Link>
  )
}

function SegItem({ t, hl }: { t: MisSegRow; hl: string }) {
  return (
    <Link href={`/seguridad/${t.id}`} className={ROW}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-zinc-400"><Highlight text={t.folio ?? ''} q={hl} /></span>
            <span className="text-sm font-semibold truncate"><Highlight text={t.category_name_snapshot ?? 'Reporte'} q={hl} /></span>
          </div>
          <p className="text-xs text-zinc-500 mt-0.5 line-clamp-2"><Highlight text={snippetAround(t.descripcion ?? '', hl)} q={hl} /></p>
          <p className="text-xs text-zinc-400 mt-0.5">
            <Highlight text={[t.area_name_snapshot, t.ubicacion].filter(Boolean).join(' · ') || '—'} q={hl} /> · {formatDate(t.created_at)}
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
  )
}

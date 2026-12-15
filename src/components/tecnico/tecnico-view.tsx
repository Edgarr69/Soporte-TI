'use client'

import { useState } from 'react'
import Link from 'next/link'
import { greetingForNow } from '@/lib/greeting'
import { Badge } from '@/components/ui/badge'
import {
  MAINTENANCE_STATUS_LABELS, MAINTENANCE_STATUS_COLORS,
  MAINTENANCE_TYPE_LABELS,
  type MaintenanceStatus, type MaintenanceType,
} from '@/lib/types'
import { cn, formatDate, formatRelative } from '@/lib/utils'
import { Wrench } from 'lucide-react'
import type { TecnicoRow } from '@/lib/mis-listas-search'
import { InfiniteListPanel, FilterChip } from '@/components/shared/infinite-list-panel'
import { useInfiniteList, useDebounced, useSyncSearchParams } from '@/components/shared/use-infinite-list'
import { Highlight, cleanQuery, snippetAround } from '@/components/shared/highlight'

const GRUPOS = [
  { value: 'activas',   label: 'Activas' },
  { value: 'terminado', label: 'Terminadas' },
  { value: 'cancelado', label: 'Canceladas' },
  { value: 'todas',     label: 'Todas' },
]

interface Props {
  activeCount:    number
  technicianName: string
  initial:        { grupo: string; q: string }
}

/**
 * Panel del técnico: saludo + sus asignaciones en el panel compartido
 * (activas / terminadas / canceladas / todas, buscador y scroll infinito
 * vía GET /api/tecnico/asignaciones).
 */
export function TecnicoView({ activeCount, technicianName, initial }: Props) {
  const greeting  = greetingForNow()
  const firstName = technicianName.split(' ')[0] || 'técnico'

  const [grupo, setGrupo] = useState(GRUPOS.some((g) => g.value === initial.grupo) ? initial.grupo : 'activas')
  const [input, setInput] = useState(initial.q)
  const q = useDebounced(input.trim())

  const params = { grupo: grupo === 'activas' ? '' : grupo, q }
  useSyncSearchParams(params)
  const list = useInfiniteList<TecnicoRow>('/api/tecnico/asignaciones', params)
  const hl   = cleanQuery(q)

  return (
    <main className="mx-auto max-w-3xl px-4 sm:px-6 py-6 sm:py-8 space-y-6 pb-20 lg:pb-8">
      <section className="space-y-2 pt-2">
        <p className="text-sm font-medium text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">
          Técnico de mantenimiento
        </p>
        <h1 className="text-4xl sm:text-5xl font-bold text-zinc-900 dark:text-zinc-50 leading-tight">
          {greeting},<br />
          <span className="text-zinc-500 dark:text-zinc-400">{firstName}.</span>
        </h1>
        <p className="text-base text-zinc-400 dark:text-zinc-500 pt-1">
          {activeCount === 0
            ? 'No tienes asignaciones activas por ahora.'
            : `Tienes ${activeCount} asignación${activeCount !== 1 ? 'es' : ''} activa${activeCount !== 1 ? 's' : ''}.`}
        </p>
      </section>

      <InfiniteListPanel
        list={list}
        className="h-[75dvh] min-h-[420px]"
        icon={<Wrench className="h-5 w-5" />}
        title="Mis asignaciones"
        search={{ value: input, onChange: setInput, placeholder: 'Buscar por folio, servicio, descripción, departamento o área…' }}
        filters={GRUPOS.map((g) => (
          <FilterChip key={g.value} active={grupo === g.value} onClick={() => setGrupo(g.value)}>{g.label}</FilterChip>
        ))}
        emptyText={q ? 'Sin coincidencias.' : grupo === 'activas' ? 'Sin asignaciones activas.' : 'Sin asignaciones en este grupo.'}
      >
        {list.rows.map((t) => {
          const cerrada = t.status === 'terminado' || t.status === 'cancelado'
          return (
            <Link
              key={t.id}
              href={`/mantenimiento/${t.id}`}
              className={cn(
                'block rounded-xl border border-zinc-200 dark:border-zinc-800 px-4 py-3 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors',
                cerrada && 'opacity-75 hover:opacity-100',
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono text-zinc-400"><Highlight text={t.folio} q={hl} /></span>
                    <span className="text-sm font-semibold truncate"><Highlight text={t.servicio} q={hl} /></span>
                  </div>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    <Highlight text={[t.department_name_snapshot ?? '—', t.area_name_snapshot].filter(Boolean).join(' · ')} q={hl} />
                  </p>
                  {hl && t.descripcion && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5 line-clamp-2">
                      <Highlight text={snippetAround(t.descripcion, hl)} q={hl} />
                    </p>
                  )}
                  <p className="text-xs text-zinc-400">
                    {cerrada
                      ? `Actualizada ${formatRelative(t.updated_at)}`
                      : <>Solicitud: {formatDate(t.fecha_solicitud)}{t.fecha_termino_estimada ? ` · Término: ${formatDate(t.fecha_termino_estimada)}` : ''}</>}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                  <Badge className={cn('text-xs', MAINTENANCE_STATUS_COLORS[t.status as MaintenanceStatus])}>
                    {MAINTENANCE_STATUS_LABELS[t.status as MaintenanceStatus] ?? t.status}
                  </Badge>
                  <Badge variant="outline" className="text-xs">
                    {MAINTENANCE_TYPE_LABELS[t.type as MaintenanceType] ?? t.type}
                  </Badge>
                </div>
              </div>
            </Link>
          )
        })}
      </InfiniteListPanel>
    </main>
  )
}

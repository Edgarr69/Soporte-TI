'use client'

import type { ReactNode } from 'react'
import { Loader2, Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { InfiniteList } from '@/components/shared/use-infinite-list'

/**
 * Caja de lista larga compartida (regla del proyecto: listas que crecen →
 * panel con buscador, filtros y scroll infinito propio). Ocupa el alto de
 * la ventana y solo la lista hace scroll.
 */
export function InfiniteListPanel<T>({
  icon, title, subtitle, headerRight, actions,
  search, filters, list, emptyText, children, className,
}: {
  icon: ReactNode
  title: string
  subtitle?: ReactNode
  /** Controles a la derecha del título (p. ej. rango de fechas) */
  headerRight?: ReactNode
  /** Contenido entre encabezado y buscador (p. ej. formulario de alta) */
  actions?: ReactNode
  search: { value: string; onChange: (v: string) => void; placeholder: string }
  filters?: ReactNode
  list: InfiniteList<T>
  emptyText: string
  children: ReactNode
  /** Para cambiar la altura cuando el panel va debajo de otro contenido */
  className?: string
}) {
  const { rows, total, hasMore, loading, error, scrollRef, sentinelRef } = list

  return (
    <div className={cn(
      'flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm',
      className ?? 'h-[calc(100dvh-10rem)] lg:h-[calc(100dvh-7rem)]',
    )}>
      <div className="flex flex-col gap-3 border-b border-zinc-100 dark:border-zinc-800 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">{icon}</div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
              {title}
              <span className="ml-2 text-sm font-normal text-zinc-400">({total})</span>
            </h1>
            {subtitle && <p className="text-xs text-zinc-500">{subtitle}</p>}
          </div>
        </div>
        {headerRight && <div className="flex items-center gap-2 flex-wrap">{headerRight}</div>}
      </div>

      {actions}

      <div className="space-y-3 border-b border-zinc-100 dark:border-zinc-800 px-5 py-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={search.value}
            onChange={(e) => search.onChange(e.target.value)}
            placeholder={search.placeholder}
            className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 py-2 pl-9 pr-3 text-sm text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        {filters && <div className="flex flex-wrap gap-2">{filters}</div>}
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-3">
        {rows.length === 0 && !loading && !error && (
          <p className="py-12 text-center text-sm text-zinc-500">{emptyText}</p>
        )}
        {error && <p className="py-6 text-center text-sm text-red-500">{error}</p>}

        <div className="space-y-2">{children}</div>

        <div ref={sentinelRef} className="h-1" />
        {loading && (
          <div className="flex items-center justify-center gap-2 py-4 text-sm text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
          </div>
        )}
        {!loading && !hasMore && rows.length > 0 && (
          <p className="py-4 text-center text-xs text-zinc-400">
            {rows.length === total ? `Fin de la lista · ${total}` : `${rows.length} de ${total}`}
          </p>
        )}
      </div>
    </div>
  )
}

/** Chip de filtro (mismo estilo en todos los paneles) */
export function FilterChip({ active, onClick, children, tone = 'dark' }: {
  active: boolean
  onClick: () => void
  children: ReactNode
  tone?: 'dark' | 'indigo'
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'text-xs px-3 py-1.5 rounded-full border transition-colors',
        active
          ? tone === 'indigo'
            ? 'bg-indigo-600 text-white border-indigo-600'
            : 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
          : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400 dark:hover:border-zinc-500',
      )}
    >
      {children}
    </button>
  )
}

export function FilterDivider() {
  return <div className="w-px bg-zinc-200 dark:bg-zinc-700 mx-1" />
}

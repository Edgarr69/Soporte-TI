'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'

/**
 * Lista con scroll infinito contra un Route Handler GET que responde
 * `{ rows, total, hasMore }` (o `{ error }`) y acepta `offset`.
 *
 * - NO usar Server Actions para esto: Next las encola una por una y con
 *   búsqueda + paginación concurrentes la respuesta se quedaba colgada.
 * - Cada combinación de parámetros es una "llave": al cambiar, la petición
 *   vieja se cancela (AbortController) y se muestra "cargando".
 */

type Page<T> = { rows: T[]; total: number; hasMore: boolean } | { error: string }

async function fetchPage<T>(endpoint: string, query: string, offset: number, signal: AbortSignal): Promise<Page<T>> {
  const sp = new URLSearchParams(query)
  sp.set('offset', String(offset))
  try {
    const res  = await fetch(`${endpoint}?${sp.toString()}`, { signal, cache: 'no-store' })
    const body = await res.json().catch(() => null)
    if (!res.ok || !body) return { error: body?.error ?? 'No se pudo cargar la lista' }
    return body as Page<T>
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    return { error: 'Sin conexión con el servidor' }
  }
}

/** Parámetros → query string estable (omite vacíos) */
export function toQuery(params: Record<string, string>) {
  const sp = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => { if (v) sp.set(k, v) })
  return sp.toString()
}

export function useInfiniteList<T>(endpoint: string, params: Record<string, string>) {
  const query = toQuery(params)
  const [nonce, setNonce] = useState(0)
  const key = `${query}#${nonce}`

  const [data, setData] = useState<{
    key: string; rows: T[]; total: number; hasMore: boolean; error: string | null
  }>({ key: '', rows: [], total: 0, hasMore: false, error: null })
  const [loadingMore, setLoadingMore] = useState(false)

  const scrollRef      = useRef<HTMLDivElement>(null)
  const sentinelRef    = useRef<HTMLDivElement>(null)
  const loadingMoreRef = useRef(false)
  const moreCtrlRef    = useRef<AbortController | null>(null)

  const current = data.key === key
  const rows    = current ? data.rows : []
  const total   = current ? data.total : 0
  const hasMore = current && data.hasMore
  const error   = current ? data.error : null
  const loading = !current || loadingMore

  // Primera página al cambiar parámetros (o al recargar)
  useEffect(() => {
    const ctrl = new AbortController()
    scrollRef.current?.scrollTo({ top: 0 })
    moreCtrlRef.current?.abort()
    fetchPage<T>(endpoint, query, 0, ctrl.signal).then((res) => {
      setData('error' in res
        ? { key, rows: [], total: 0, hasMore: false, error: res.error }
        : { key, rows: res.rows, total: res.total, hasMore: res.hasMore, error: null })
    }).catch(() => { /* cancelada: hay una búsqueda más nueva */ })
    return () => ctrl.abort()
  }, [endpoint, query, key])

  const loadMore = useCallback(() => {
    if (loadingMoreRef.current) return
    loadingMoreRef.current = true
    setLoadingMore(true)
    const ctrl = new AbortController()
    moreCtrlRef.current = ctrl
    const k = key
    fetchPage<T>(endpoint, query, rows.length, ctrl.signal).then((res) => {
      setData((prev) => {
        if (prev.key !== k) return prev
        if ('error' in res) return { ...prev, hasMore: false, error: res.error }
        return { ...prev, rows: [...prev.rows, ...res.rows], total: res.total, hasMore: res.hasMore }
      })
    }).catch(() => { /* cancelada */ }).finally(() => {
      loadingMoreRef.current = false
      setLoadingMore(false)
    })
  }, [endpoint, query, key, rows.length])

  // Al acercarse el centinela al fondo del contenedor, siguiente página
  useEffect(() => {
    if (!hasMore) return
    const el = sentinelRef.current
    if (!el) return
    const obs = new IntersectionObserver(
      (entries) => { if (entries[0]?.isIntersecting) loadMore() },
      { root: scrollRef.current, rootMargin: '200px' },
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [hasMore, loadMore])

  /** Vuelve a cargar desde la primera página (p. ej. tras crear un registro) */
  const reload = useCallback(() => setNonce((n) => n + 1), [])

  /** Cambia filas ya cargadas sin recargar (p. ej. tras editar o borrar una) */
  const mutateRows = useCallback((fn: (rows: T[]) => T[], totalDelta = 0) => {
    setData((prev) => ({ ...prev, rows: fn(prev.rows), total: Math.max(0, prev.total + totalDelta) }))
  }, [])

  return { rows, total, hasMore, loading, error, scrollRef, sentinelRef, reload, mutateRows }
}

export type InfiniteList<T> = ReturnType<typeof useInfiniteList<T>>

/** Valor con espera (para el buscador: no consultar en cada tecla) */
export function useDebounced<V>(value: V, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

/**
 * Refleja los filtros en la URL para conservarlos al volver de un detalle.
 * Con router.replace — NO window.history.replaceState: el router de Next
 * restauraba su propia URL vieja al regresar y se perdían los filtros.
 */
export function useSyncSearchParams(params: Record<string, string>) {
  const router   = useRouter()
  const pathname = usePathname()
  const query    = toQuery(params)
  useEffect(() => {
    if (query === window.location.search.slice(1)) return
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [query, pathname, router])
}

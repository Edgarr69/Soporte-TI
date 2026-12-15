import { getAuthedProfile } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { NIVELES_RIESGO, type NivelRiesgo } from '@/lib/types'

/**
 * Búsqueda paginada de reportes de Seguridad e Higiene para el panel
 * /admin/seguridad/tickets (scroll infinito), servida vía GET en
 * /api/seguridad/reportes (fetch + AbortController, no Server Actions).
 */

export interface SegSearchRow {
  id: string
  folio: string
  status: string
  nivel_riesgo: string
  category_name_snapshot: string | null
  department_name_snapshot: string | null
  area_name_snapshot: string | null
  ubicacion: string
  descripcion: string
  fecha_reporte: string
  created_at: string
  user: { full_name: string | null; email: string } | null
}

export interface SegSearchParams {
  from: string          // YYYY-MM-DD (fecha_reporte)
  to: string
  status?: string       // un estado o 'abiertos'
  riesgo?: string
  q?: string            // folio, descripción, ubicación, categoría o área
  offset: number
}

export type SegSearchResult =
  | { rows: SegSearchRow[]; total: number; hasMore: boolean }
  | { error: string; status: number }

export const SEG_SEARCH_PAGE_SIZE = 20

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
export const SEG_STATUSES = ['pendiente', 'en_revision', 'en_proceso', 'terminado', 'cancelado']
const ABIERTOS = ['pendiente', 'en_revision', 'en_proceso']

export async function searchSeguridadReports(p: SegSearchParams): Promise<SegSearchResult> {
  const { user, profile } = await getAuthedProfile()
  if (!user) return { error: 'No autenticado', status: 401 }
  if (!profile || !['admin_seguridad', 'super_admin'].includes(profile.role))
    return { error: 'Sin permiso', status: 403 }

  if (!ISO_DATE.test(p.from) || !ISO_DATE.test(p.to)) return { error: 'Rango de fechas inválido', status: 400 }
  const offset = Math.max(0, Math.floor(Number(p.offset) || 0))

  // Rol ya validado — cliente de servicio para no depender de la RLS de
  // profiles en el join con el solicitante (igual que la lista anterior)
  let query = createAdminClient()
    .from('seguridad_tickets')
    .select(`
      id, folio, status, nivel_riesgo, category_name_snapshot,
      department_name_snapshot, area_name_snapshot, ubicacion, descripcion,
      fecha_reporte, created_at,
      user:profiles!user_id(full_name, email)
    `, { count: 'exact' })
    .gte('fecha_reporte', p.from)
    .lte('fecha_reporte', p.to)
    .order('created_at', { ascending: false })
    .range(offset, offset + SEG_SEARCH_PAGE_SIZE - 1)

  if (p.status === 'abiertos') query = query.in('status', ABIERTOS)
  else if (p.status && SEG_STATUSES.includes(p.status)) query = query.eq('status', p.status)
  if (p.riesgo && NIVELES_RIESGO.includes(p.riesgo as NivelRiesgo)) query = query.eq('nivel_riesgo', p.riesgo)

  // Se quitan comodines y caracteres de sintaxis de PostgREST (, ( ) ")
  const q = (p.q ?? '').replace(/[%_,()"\\*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)
  if (q) {
    const like = `"%${q}%"`
    query = query.or([
      `folio.ilike.${like}`, `descripcion.ilike.${like}`, `ubicacion.ilike.${like}`,
      `category_name_snapshot.ilike.${like}`, `area_name_snapshot.ilike.${like}`,
    ].join(','))
  }

  const { data, count, error } = await query
  if (error) {
    console.error('[searchSeguridadReports]', error.message)
    return { error: 'No se pudieron cargar los reportes', status: 500 }
  }

  const rows  = (data ?? []) as unknown as SegSearchRow[]
  const total = count ?? 0
  return { rows, total, hasMore: offset + rows.length < total }
}

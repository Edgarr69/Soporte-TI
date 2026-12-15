import { getAuthedProfile } from '@/lib/auth'
import { PRIORITY_LABELS, STATUS_LABELS } from '@/lib/types'

/**
 * Búsqueda paginada de tickets de Sistemas para el panel
 * /admin/sistemas/tickets (scroll infinito), servida vía GET en
 * /api/sistemas/tickets (fetch + AbortController, no Server Actions).
 */

export interface SisSearchRow {
  id: string
  folio: string
  status: string
  priority: string
  description: string
  is_reopened: boolean
  fecha_reporte: string
  created_at: string
  ticket_categories: { name: string } | null
  ticket_subcategories: { name: string } | null
  user: { full_name: string | null; email: string } | null
  department: { name: string } | null
}

export interface SisSearchParams {
  from: string          // YYYY-MM-DD (fecha_reporte)
  to: string
  status?: string
  priority?: string
  q?: string            // folio, descripción, usuario o departamento
  offset: number
}

export type SisSearchResult =
  | { rows: SisSearchRow[]; total: number; hasMore: boolean }
  | { error: string; status: number }

export const SIS_SEARCH_PAGE_SIZE = 20

const ISO_DATE   = /^\d{4}-\d{2}-\d{2}$/
const UUID       = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const SIS_STATUSES   = Object.keys(STATUS_LABELS)
export const SIS_PRIORITIES = Object.keys(PRIORITY_LABELS)

export async function searchSistemasTickets(p: SisSearchParams): Promise<SisSearchResult> {
  const { supabase, user, profile } = await getAuthedProfile()
  if (!user) return { error: 'No autenticado', status: 401 }
  if (!profile || !['admin_sistemas', 'super_admin'].includes(profile.role))
    return { error: 'Sin permiso', status: 403 }

  if (!ISO_DATE.test(p.from) || !ISO_DATE.test(p.to)) return { error: 'Rango de fechas inválido', status: 400 }
  const offset = Math.max(0, Math.floor(Number(p.offset) || 0))

  let query = supabase
    .from('tickets')
    .select(`
      id, folio, status, priority, description, is_reopened, fecha_reporte, created_at,
      ticket_categories(name),
      ticket_subcategories(name),
      user:profiles(full_name, email),
      department:departments(name)
    `, { count: 'exact' })
    .gte('fecha_reporte', p.from)
    .lte('fecha_reporte', p.to)
    .order('created_at', { ascending: false })
    .range(offset, offset + SIS_SEARCH_PAGE_SIZE - 1)

  if (p.status   && SIS_STATUSES.includes(p.status))     query = query.eq('status', p.status)
  if (p.priority && SIS_PRIORITIES.includes(p.priority)) query = query.eq('priority', p.priority)

  // Se quitan comodines y caracteres de sintaxis de PostgREST (, ( ) ")
  const q = (p.q ?? '').replace(/[%_,()"\\*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)
  if (q) {
    const like = `"%${q}%"`
    // Usuario y departamento viven en otras tablas: se buscan sus ids primero
    const [{ data: users }, { data: deps }] = await Promise.all([
      supabase.from('profiles').select('id').or(`full_name.ilike.${like},email.ilike.${like}`).limit(200),
      supabase.from('departments').select('id').ilike('name', `%${q}%`),
    ])
    const userIds = (users ?? []).map((u) => u.id).filter((id) => UUID.test(id))
    const depIds  = (deps  ?? []).map((d) => d.id).filter((id) => UUID.test(id))
    const conds = [`folio.ilike.${like}`, `description.ilike.${like}`]
    if (userIds.length) conds.push(`user_id.in.(${userIds.join(',')})`)
    if (depIds.length)  conds.push(`department_id.in.(${depIds.join(',')})`)
    query = query.or(conds.join(','))
  }

  const { data, count, error } = await query
  if (error) {
    console.error('[searchSistemasTickets]', error.message)
    return { error: 'No se pudieron cargar los tickets', status: 500 }
  }

  const rows  = (data ?? []) as unknown as SisSearchRow[]
  const total = count ?? 0
  return { rows, total, hasMore: offset + rows.length < total }
}

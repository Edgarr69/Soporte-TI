import { getAuthedProfile } from '@/lib/auth'

/**
 * Búsqueda paginada de solicitudes de mantenimiento para el panel
 * /admin/mantenimiento/tickets (scroll infinito). Se sirve vía GET en
 * /api/mantenimiento/solicitudes — NO como Server Action: Next encola las
 * Server Actions una por una y con búsquedas/paginación concurrentes la
 * respuesta podía quedarse colgada; con fetch + AbortController la petición
 * vieja se cancela limpiamente.
 */

export interface MantSearchRow {
  id: string
  folio: string
  type: string
  status: string
  servicio: string
  descripcion: string | null
  department_name_snapshot: string | null
  area_name_snapshot: string | null
  tecnico_nombre_snapshot: string | null
  fecha_solicitud: string
  updated_at: string
  seguridad_ticket_id: string | null
  user: { full_name: string | null; email: string } | null
}

export interface MantSearchParams {
  from: string          // YYYY-MM-DD (fecha_solicitud)
  to: string            // YYYY-MM-DD
  status?: string
  type?: string
  q?: string            // folio o palabra clave (servicio / descripción)
  offset: number
}

export type MantSearchResult =
  | { rows: MantSearchRow[]; total: number; hasMore: boolean }
  | { error: string; status: number }

export const MANT_SEARCH_PAGE_SIZE = 20

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const STATUSES = ['pendiente', 'en_revision', 'asignado', 'en_proceso', 'terminado', 'cancelado']
const TYPES    = ['general', 'maquinaria']

export async function searchMaintenanceTickets(p: MantSearchParams): Promise<MantSearchResult> {
  const { supabase, user, profile } = await getAuthedProfile()
  if (!user) return { error: 'No autenticado', status: 401 }
  if (!profile || !['admin_mantenimiento', 'super_admin'].includes(profile.role))
    return { error: 'Sin permiso', status: 403 }

  if (!ISO_DATE.test(p.from) || !ISO_DATE.test(p.to)) return { error: 'Rango de fechas inválido', status: 400 }
  const offset = Math.max(0, Math.floor(Number(p.offset) || 0))

  let query = supabase
    .from('maintenance_tickets')
    .select(`
      id, folio, type, status, servicio, descripcion,
      department_name_snapshot, area_name_snapshot, tecnico_nombre_snapshot,
      fecha_solicitud, updated_at, seguridad_ticket_id,
      user:profiles!user_id(full_name, email)
    `, { count: 'exact' })
    .gte('fecha_solicitud', p.from)
    .lte('fecha_solicitud', p.to)
    .order('created_at', { ascending: false })
    .range(offset, offset + MANT_SEARCH_PAGE_SIZE - 1)

  if (p.status && STATUSES.includes(p.status)) query = query.eq('status', p.status)
  if (p.type   && TYPES.includes(p.type))      query = query.eq('type', p.type)

  // Se quitan comodines y caracteres de sintaxis de PostgREST (, ( ) ")
  const q = (p.q ?? '').replace(/[%_,()"\\*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)
  if (q) {
    const like = `"%${q}%"`
    query = query.or(`folio.ilike.${like},servicio.ilike.${like},descripcion.ilike.${like}`)
  }

  const { data, count, error } = await query
  if (error) {
    console.error('[searchMaintenanceTickets]', error.message)
    return { error: 'No se pudieron cargar las solicitudes', status: 500 }
  }

  const rows  = (data ?? []) as unknown as MantSearchRow[]
  const total = count ?? 0
  return { rows, total, hasMore: offset + rows.length < total }
}

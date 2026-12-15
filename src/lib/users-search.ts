import { getAuthedProfile } from '@/lib/auth'

/**
 * Búsqueda paginada de usuarios para /admin/usuarios (scroll infinito),
 * servida vía GET /api/usuarios. Cada admin solo ve los roles que le
 * corresponden (misma regla que tenía la página).
 */

export const USERS_ADMIN_ROLES = ['super_admin', 'admin_sistemas', 'admin_mantenimiento', 'admin_seguridad']

/** Qué roles puede ver cada admin en /admin/usuarios */
export const VISIBLE_ROLES: Record<string, string[]> = {
  super_admin:         ['usuario', 'admin_sistemas', 'admin_mantenimiento', 'admin_seguridad', 'super_admin', 'tecnico_mantenimiento'],
  admin_sistemas:      ['usuario'],
  admin_seguridad:     ['usuario'],
  admin_mantenimiento: ['usuario', 'tecnico_mantenimiento'],
}

export interface UserSearchRow {
  id: string
  email: string
  full_name: string | null
  role: string
  first_login_completed: boolean
  created_at: string
  department_id: string | null
  department: { name: string } | null
  department_other: string | null
  encargado_nombre: string | null
}

export interface UserSearchParams {
  q?: string             // nombre, correo o departamento (catálogo u "Otro")
  offset: number
}

export type UserSearchResult =
  | { rows: UserSearchRow[]; total: number; hasMore: boolean }
  | { error: string; status: number }

export const USERS_PAGE_SIZE = 20

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function searchUsers(p: UserSearchParams): Promise<UserSearchResult> {
  const { supabase, user, profile } = await getAuthedProfile()
  if (!user) return { error: 'No autenticado', status: 401 }
  if (!profile || !USERS_ADMIN_ROLES.includes(profile.role)) return { error: 'Sin permiso', status: 403 }

  const roles    = VISIBLE_ROLES[profile.role] ?? ['usuario']
  const offset   = Math.max(0, Math.floor(Number(p.offset) || 0))

  let query = supabase
    .from('profiles')
    .select('id, email, full_name, role, first_login_completed, created_at, department_id, department_other, encargado_nombre, department:departments(name)', { count: 'exact' })
    .in('role', roles)
    .order('created_at', { ascending: false })
    .range(offset, offset + USERS_PAGE_SIZE - 1)

  // Se quitan comodines y caracteres de sintaxis de PostgREST (, ( ) ")
  const q = (p.q ?? '').replace(/[%_,()"\\*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)
  if (q) {
    const like = `"%${q}%"`
    // El nombre del departamento vive en otra tabla: se buscan sus ids primero
    const { data: deps } = await supabase.from('departments').select('id').ilike('name', `%${q}%`)
    const depIds = (deps ?? []).map((d) => d.id).filter((id) => UUID.test(id))
    const conds = [`full_name.ilike.${like}`, `email.ilike.${like}`, `department_other.ilike.${like}`]
    if (depIds.length) conds.push(`department_id.in.(${depIds.join(',')})`)
    query = query.or(conds.join(','))
  }

  const { data, count, error } = await query
  if (error) {
    console.error('[searchUsers]', error.message)
    return { error: 'No se pudieron cargar los usuarios', status: 500 }
  }

  const rows  = (data ?? []) as unknown as UserSearchRow[]
  const total = count ?? 0
  return { rows, total, hasMore: offset + rows.length < total }
}

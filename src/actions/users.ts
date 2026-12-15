'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath, revalidateTag } from 'next/cache'
import type { Role } from '@/lib/types'
import { createAdminNotification } from '@/actions/admin-notifications'
import { isOtroDepartment } from '@/lib/utils'
import { USERS_ADMIN_ROLES, VISIBLE_ROLES } from '@/lib/users-search'

// ─── Crear usuario (solo super_admin o admin_sistemas) ────

export async function createUser(data: {
  email: string
  password: string
  full_name?: string
  role: Role
  department_id?: string
  department_other?: string
  encargado_nombre?: string
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'No autenticado' }

  const { data: adminProfile } = await supabase
    .from('profiles').select('role').eq('id', user.id).single()

  const allowedRoles: Role[] = ['super_admin', 'admin_sistemas', 'admin_mantenimiento', 'admin_seguridad']
  if (!adminProfile || !allowedRoles.includes(adminProfile.role as Role))
    return { error: 'Sin permiso' }

  // Validar el rol asignable según quién crea (la UI ya lo restringe, pero
  // las server actions son endpoints públicos — sin esto un admin podría
  // crear cuentas con un rol superior al suyo)
  const creatableRolesByAdmin: Record<string, Role[]> = {
    super_admin:        ['usuario', 'tecnico_mantenimiento', 'admin_sistemas', 'admin_mantenimiento', 'admin_seguridad', 'super_admin'],
    admin_sistemas:     ['usuario'],
    admin_mantenimiento: ['usuario', 'tecnico_mantenimiento'],
    admin_seguridad:    ['usuario'],
  }
  if (!creatableRolesByAdmin[adminProfile.role]?.includes(data.role))
    return { error: 'Sin permiso para crear usuarios con ese rol' }

  // Use service role client for admin operations
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { error: 'Configuración de servidor incompleta' }

  const adminSupabase = createAdminClient()

  // Create auth user
  const { data: newUser, error: createErr } = await adminSupabase.auth.admin.createUser({
    email:     data.email,
    password:  data.password,
    email_confirm: true,
  })

  if (createErr || !newUser.user) return { error: createErr?.message ?? 'Error al crear usuario' }

  // Update profile (created by trigger) with role and optional preloaded data
  const profileUpdates: Record<string, unknown> = {
    role: data.role,
  }
  if (data.full_name)         profileUpdates.full_name         = data.full_name.trim()
  if (data.department_id)     profileUpdates.department_id     = data.department_id
  if (data.encargado_nombre)  profileUpdates.encargado_nombre  = data.encargado_nombre.trim()

  // Departamento "Otro": exige el texto libre (se valida contra la BD,
  // no contra lo que diga el cliente)
  let deptIsOtro = false
  if (data.department_id) {
    const { data: dept } = await adminSupabase
      .from('departments').select('name').eq('id', data.department_id).single()
    deptIsOtro = isOtroDepartment(dept?.name)
  }
  const deptOther = data.department_other?.trim().slice(0, 100) ?? ''
  if (deptIsOtro && deptOther) profileUpdates.department_other = deptOther

  // If admin pre-loaded all required fields, mark first_login_completed
  if (data.full_name && data.department_id && data.encargado_nombre && (!deptIsOtro || deptOther)) {
    profileUpdates.first_login_completed = true
  }

  const { error: profileErr } = await adminSupabase
    .from('profiles')
    .update(profileUpdates)
    .eq('id', newUser.user.id)

  if (profileErr) {
    await adminSupabase.auth.admin.deleteUser(newUser.user.id)
    return { error: 'Error al configurar el perfil del usuario' }
  }

  // Admin notification
  const { data: actorU } = await supabase
    .from('profiles').select('full_name, email').eq('id', user.id).single()
  const actorNameU  = actorU?.full_name ?? actorU?.email ?? 'Admin'
  const newUserName = data.full_name ?? data.email
  await createAdminNotification({
    title:      'Nuevo usuario registrado',
    message:    `${actorNameU} creó la cuenta de ${newUserName} con rol ${data.role}`,
    type:       'user_created',
    module:     'global',
    actorId:    user.id,
    actorName:  actorNameU,
    targetId:   newUser.user.id,
    targetType: 'user',
  })

  revalidatePath('/admin/usuarios')
  revalidateTag('technicians', {})
  return { success: true, userId: newUser.user.id }
}

// ─── Actualizar rol de usuario ─────────────────────────────

export async function updateUserRole(targetUserId: string, newRole: Role) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'No autenticado' }

  const { data: adminProfile } = await supabase
    .from('profiles').select('role').eq('id', user.id).single()

  const isSuperAdmin = adminProfile?.role === 'super_admin'
  const isMantAdmin  = adminProfile?.role === 'admin_mantenimiento'

  if (!isSuperAdmin && !isMantAdmin)
    return { error: 'Sin permiso para cambiar roles' }

  // Nadie puede cambiar su propio rol
  if (targetUserId === user.id)
    return { error: 'No puedes cambiar tu propio rol' }

  if (isMantAdmin) {
    const { data: targetProfile } = await supabase
      .from('profiles').select('role').eq('id', targetUserId).single()
    // Solo puede cambiar rol de usuarios y técnicos; no puede tocar roles admin ni super_admin
    const mantTargetableRoles: Role[] = ['usuario', 'tecnico_mantenimiento']
    if (!targetProfile || !mantTargetableRoles.includes(targetProfile.role as Role))
      return { error: 'Sin permiso para cambiar el rol de ese usuario' }

    const mantAllowedRoles: Role[] = ['usuario', 'tecnico_mantenimiento']
    if (!mantAllowedRoles.includes(newRole))
      return { error: 'Solo puedes asignar Usuario o Técnico de Mantenimiento' }
  }

  // Usar service role para saltarse RLS en profiles
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { error: 'Configuración de servidor incompleta' }

  const adminSupabase = createAdminClient()

  const { error } = await adminSupabase
    .from('profiles')
    .update({ role: newRole })
    .eq('id', targetUserId)

  if (error) return { error: error.message }

  // Admin notification
  const [{ data: actorR }, { data: targetR }] = await Promise.all([
    supabase.from('profiles').select('full_name, email').eq('id', user.id).single(),
    supabase.from('profiles').select('full_name, email').eq('id', targetUserId).single(),
  ])
  const actorNameR  = actorR?.full_name  ?? actorR?.email  ?? 'Admin'
  const targetNameR = targetR?.full_name ?? targetR?.email ?? targetUserId
  await createAdminNotification({
    title:      'Rol de usuario actualizado',
    message:    `${actorNameR} cambió el rol de ${targetNameR} a ${newRole}`,
    type:       'user_role_changed',
    module:     'global',
    actorId:    user.id,
    actorName:  actorNameR,
    targetId:   targetUserId,
    targetType: 'user',
  })

  revalidatePath('/admin/usuarios')
  revalidateTag('technicians', {})
  return { success: true }
}

// ─── Corregir perfil de un usuario ────────────────────────
// Para cuando el usuario capturó mal su departamento o encargado. Lo puede
// hacer el super_admin con cualquiera y cada admin con los roles que ve en
// /admin/usuarios (VISIBLE_ROLES). Los tickets ya creados conservan su
// propia copia del departamento; esto aplica a lo nuevo.

export async function updateUserProfile(targetUserId: string, data: {
  full_name: string
  department_id: string
  department_other?: string
  encargado_nombre: string
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'No autenticado' }

  const { data: adminProfile } = await supabase
    .from('profiles').select('role, full_name, email').eq('id', user.id).single()
  if (!adminProfile || !USERS_ADMIN_ROLES.includes(adminProfile.role))
    return { error: 'Sin permiso' }

  const fullName  = data.full_name?.trim().slice(0, 100) ?? ''
  const encargado = data.encargado_nombre?.trim().slice(0, 100) ?? ''
  if (!fullName)  return { error: 'El nombre es obligatorio' }
  if (!encargado) return { error: 'El encargado es obligatorio' }
  if (!data.department_id) return { error: 'El departamento es obligatorio' }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { error: 'Configuración de servidor incompleta' }
  const adminSupabase = createAdminClient()

  const [{ data: target }, { data: dept }] = await Promise.all([
    adminSupabase.from('profiles').select('role, full_name, email').eq('id', targetUserId).single(),
    adminSupabase.from('departments').select('name').eq('id', data.department_id).single(),
  ])
  if (!target) return { error: 'Usuario no encontrado' }
  if (!(VISIBLE_ROLES[adminProfile.role] ?? []).includes(target.role))
    return { error: 'Sin permiso para editar a ese usuario' }
  if (!dept) return { error: 'Departamento no válido' }

  // Departamento "Otro": exige el texto libre; si no es "Otro" se limpia
  const deptIsOtro = isOtroDepartment(dept.name)
  const deptOther  = data.department_other?.trim().slice(0, 100) ?? ''
  if (deptIsOtro && !deptOther) return { error: 'Escribe cuál departamento' }

  const { error } = await adminSupabase
    .from('profiles')
    .update({
      full_name:             fullName,
      department_id:         data.department_id,
      department_other:      deptIsOtro ? deptOther : null,
      encargado_nombre:      encargado,
      // Con todo capturado ya no necesita la pantalla "completar perfil"
      first_login_completed: true,
    })
    .eq('id', targetUserId)
  if (error) return { error: 'No se pudo actualizar el perfil' }

  const actorName  = adminProfile.full_name ?? adminProfile.email ?? 'Admin'
  const targetName = fullName || target.email
  await createAdminNotification({
    title:      'Perfil de usuario corregido',
    message:    `${actorName} actualizó el perfil de ${targetName}: ${deptIsOtro ? deptOther : dept.name} · encargado ${encargado}`,
    type:       'user_profile_updated',
    module:     'global',
    actorId:    user.id,
    actorName,
    targetId:   targetUserId,
    targetType: 'user',
  })

  revalidatePath('/admin/usuarios')
  revalidateTag('technicians', {})
  return {
    success: true,
    profile: {
      full_name:             fullName,
      department_id:         data.department_id,
      department:            { name: dept.name },
      department_other:      deptIsOtro ? deptOther : null,
      encargado_nombre:      encargado,
      first_login_completed: true,
    },
  }
}

// ─── Eliminar usuario ──────────────────────────────────────

export async function deleteUser(targetUserId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'No autenticado' }

  const { data: adminProfile } = await supabase
    .from('profiles').select('role').eq('id', user.id).single()

  const allowedRoles: Role[] = ['super_admin', 'admin_sistemas', 'admin_mantenimiento', 'admin_seguridad']
  if (!adminProfile || !allowedRoles.includes(adminProfile.role as Role))
    return { error: 'Sin permiso' }

  if (targetUserId === user.id) return { error: 'No puedes eliminarte a ti mismo' }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { error: 'Configuración de servidor incompleta' }

  const adminSupabase = createAdminClient()

  // Misma jerarquía que en createUser: cada admin solo puede eliminar
  // usuarios cuyo rol podría crear (la UI ya lo restringe, pero las
  // server actions son endpoints públicos). El rol del target se lee con
  // el cliente de servicio para no depender de la RLS de profiles.
  const deletableRolesByAdmin: Record<string, Role[]> = {
    super_admin:        ['usuario', 'tecnico_mantenimiento', 'admin_sistemas', 'admin_mantenimiento', 'admin_seguridad', 'super_admin'],
    admin_sistemas:     ['usuario'],
    admin_mantenimiento: ['usuario', 'tecnico_mantenimiento'],
    admin_seguridad:    ['usuario'],
  }
  const { data: targetProfile } = await adminSupabase
    .from('profiles').select('role').eq('id', targetUserId).single()
  if (!targetProfile) return { error: 'Usuario no encontrado' }
  if (!deletableRolesByAdmin[adminProfile.role]?.includes(targetProfile.role as Role))
    return { error: 'Sin permiso para eliminar usuarios con ese rol' }

  // Con tickets propios no se borra: se perdería quién los levantó y las
  // llaves foráneas lo impedirían de todos modos (error genérico de Auth).
  // Se piden borrar primero, desde el detalle de cada ticket.
  const counts = await Promise.all(
    (['tickets', 'maintenance_tickets', 'seguridad_tickets'] as const).map((t) =>
      adminSupabase.from(t).select('id', { count: 'exact', head: true }).eq('user_id', targetUserId),
    ),
  )
  const [nSis, nMt, nSeg] = counts.map((c) => c.count ?? 0)
  if (nSis + nMt + nSeg > 0) {
    const parts = [
      nSis && `${nSis} de sistemas`, nMt && `${nMt} de mantenimiento`, nSeg && `${nSeg} de seguridad`,
    ].filter(Boolean).join(', ')
    return { error: `Este usuario tiene tickets (${parts}). Elimínalos primero desde su detalle.` }
  }

  const { error } = await adminSupabase.auth.admin.deleteUser(targetUserId)
  if (error) {
    console.error('[deleteUser]', error.message)
    return { error: error.message.includes('Database error')
      ? 'No se pudo eliminar: el usuario tiene comentarios o historial en tickets de otras personas.'
      : error.message }
  }

  revalidatePath('/admin/mantenimiento/tecnicos')
  revalidatePath('/admin/usuarios')
  revalidateTag('technicians', {})
  return { success: true }
}

// ─── Cambiar contraseña de un usuario (solo super_admin) ──

export async function updateUserPassword(targetUserId: string, newPassword: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'No autenticado' }

  const { data: adminProfile } = await supabase
    .from('profiles').select('role').eq('id', user.id).single()
  if (adminProfile?.role !== 'super_admin')
    return { error: 'Sin permiso para cambiar contraseñas' }

  if (typeof newPassword !== 'string' || newPassword.length < 6)
    return { error: 'La contraseña debe tener al menos 6 caracteres' }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { error: 'Configuración de servidor incompleta' }

  const adminSupabase = createAdminClient()
  const { error } = await adminSupabase.auth.admin.updateUserById(targetUserId, {
    password: newPassword,
  })
  if (error) return { error: error.message }

  return { success: true }
}

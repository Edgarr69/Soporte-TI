export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { UsersView } from '@/components/admin/users-view'
import { sortDepartments } from '@/lib/utils'
import { getAuthedProfile } from '@/lib/auth'
import { USERS_ADMIN_ROLES } from '@/lib/users-search'

export default async function AdminUsuariosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const params = await searchParams
  const { supabase, user, profile } = await getAuthedProfile()
  if (!user) redirect('/login')
  if (!profile || !USERS_ADMIN_ROLES.includes(profile.role)) redirect('/dashboard')

  const { data: departments } = await supabase.from('departments').select('id, name').order('name')

  // La lista la carga el panel por páginas (GET /api/usuarios)
  return (
    <UsersView
      departments={sortDepartments(departments ?? [])}
      currentRole={profile.role}
      currentUserId={user.id}
      initial={{ q: (params.q ?? '').slice(0, 100) }}
    />
  )
}

export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { NotificationsView } from '@/components/shared/notifications-view'
import { getAuthedProfile } from '@/lib/auth'

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const { supabase, user, profile } = await getAuthedProfile()
  if (!user) redirect('/login')

  if (!profile?.first_login_completed) redirect('/completar-perfil')

  // Avisos de los tickets propios, de cualquier módulo — también para los
  // admins que levantan tickets como usuario (sus avisos de admin van al historial).
  // Aquí solo el total sin leer; la lista la pide el panel por páginas.
  const { count } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .eq('is_read', false)

  const sp = await searchParams
  return (
    <main className="mx-auto max-w-3xl px-4 sm:px-6 py-6">
      <NotificationsView userId={user.id} initialUnread={count ?? 0} initialQ={sp.q ?? ''} />
    </main>
  )
}

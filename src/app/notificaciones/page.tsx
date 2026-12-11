export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { NotificationsView } from '@/components/shared/notifications-view'
import { getAuthedProfile } from '@/lib/auth'

export default async function NotificationsPage() {
  const { supabase, user, profile } = await getAuthedProfile()
  if (!user) redirect('/login')

  if (!profile?.first_login_completed) redirect('/completar-perfil')

  // Avisos de los tickets propios, de cualquier módulo — también para los
  // admins que levantan tickets como usuario (sus avisos de admin van al historial)
  const { data: notifications } = await supabase
    .from('notifications')
    .select('id, user_id, ticket_id, type, module, title, body, is_read, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(50)

  return (
    <main className="mx-auto max-w-2xl px-4 sm:px-6 py-8">
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50 mb-6">
          Notificaciones
        </h1>
        <NotificationsView
          initialNotifications={notifications ?? []}
          userId={user.id}
        />
    </main>
  )
}

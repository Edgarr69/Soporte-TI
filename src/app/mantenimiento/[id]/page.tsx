export const dynamic = 'force-dynamic'

import { redirect, notFound } from 'next/navigation'
import { MaintenanceDetail } from '@/components/mantenimiento/maintenance-detail'
import { getAuthedProfile } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'

export default async function MantenimientoDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  const { supabase, user, profile } = await getAuthedProfile()
  if (!user) redirect('/login')

  if (!profile?.first_login_completed) redirect('/completar-perfil')

  const { data: ticket } = await supabase
    .from('maintenance_tickets')
    .select('*, category:maintenance_categories(name)')
    .eq('id', id)
    .single()

  // Acceso: dueño del ticket, técnico asignado (llega desde /tecnico) o admin
  // — los admins normalmente usan /admin/mantenimiento/tickets/[id]
  const isAdmin   = ['admin_mantenimiento', 'super_admin'].includes(profile.role)
  const isOwner   = ticket?.user_id === user.id
  const isTecnico = !!ticket && ticket.tecnico_id === user.id
  if (!ticket || (!isOwner && !isTecnico && !isAdmin)) notFound()

  const [{ data: statusHistory }, { data: comments }] =
    await Promise.all([
      supabase
        .from('maintenance_status_history')
        .select('*, changer:profiles!changed_by(full_name, email)')
        .eq('ticket_id', id)
        .order('created_at', { ascending: true }),
      supabase
        .from('maintenance_comments')
        .select('*, author_id, author:profiles(full_name, email)')
        .eq('ticket_id', id)
        .eq('is_internal', false)
        .order('created_at', { ascending: true }),
    ])

  // Fotos de la solicitud para el técnico asignado. El bucket es privado y el
  // técnico no tiene RLS sobre maintenance_evidencias: se leen con service
  // role (ya se validó arriba que es el técnico) y se firman por 1 h
  let imagenes: { id: string; file_name: string; url: string }[] = []
  if (isTecnico) {
    const admin = createAdminClient()
    const { data: evid } = await admin
      .from('maintenance_evidencias')
      .select('id, file_name, file_path')
      .eq('ticket_id', id)
      .eq('type', 'evidencia')
      .like('mime_type', 'image/%')
      .order('created_at', { ascending: true })
      .limit(50)
    if (evid && evid.length > 0) {
      const { data: signed } = await admin.storage
        .from('maintenance-docs')
        .createSignedUrls(evid.map((e) => e.file_path), 3600)
      const urlByPath = new Map((signed ?? []).filter((s) => s.signedUrl && s.path).map((s) => [s.path as string, s.signedUrl]))
      imagenes = evid
        .filter((e) => urlByPath.has(e.file_path))
        .map((e) => ({ id: e.id, file_name: e.file_name, url: urlByPath.get(e.file_path)! }))
    }
  }

  const history = statusHistory ?? []
  const lastEntry = history[history.length - 1]
  const isReopened = ticket.status === 'pendiente' &&
    (lastEntry?.from_status === 'terminado' || lastEntry?.from_status === 'cancelado')

  // Supabase devuelve joins como array — normalizar a objeto
  type RawComment = { id: string; body: string; created_at: string; author_id: string | null; author: { full_name: string; email: string } | { full_name: string; email: string }[] | null }
  const normalizedComments = (comments ?? []).map((c: RawComment) => ({
    id:         c.id,
    body:       c.body,
    created_at: c.created_at,
    author_id:  c.author_id,
    author:     Array.isArray(c.author) ? (c.author[0] ?? null) : c.author,
  }))

  return (
    <main className="mx-auto max-w-6xl px-4 sm:px-6 py-8">
      <MaintenanceDetail
        ticket={ticket}
        statusHistory={history}
        comments={normalizedComments}
        currentUserId={user.id}
        currentUserName={profile?.full_name ?? user.email ?? ''}
        isReopened={isReopened}
        isOwner={isOwner}
        imagenes={imagenes}
        backHref={isTecnico && !isOwner ? '/tecnico' : '/mis-tickets'}
      />
    </main>
  )
}

'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { onBroadcast } from '@/lib/realtime'
import { Button } from '@/components/ui/button'
import { Bell, Check, ExternalLink } from 'lucide-react'
import type { Notification } from '@/lib/types'
import { formatRelative, cn } from '@/lib/utils'
import { toast } from 'sonner'
import { NotifDetailModal, toNotifItem, type NotifItem } from '@/components/shared/notif-detail-modal'
import { InfiniteListPanel } from '@/components/shared/infinite-list-panel'
import { useInfiniteList, useDebounced, useSyncSearchParams } from '@/components/shared/use-infinite-list'
import { Highlight, cleanQuery, snippetAround } from '@/components/shared/highlight'

interface Props {
  userId: string
  initialUnread: number
  initialQ: string
}

/**
 * Centro de notificaciones sobre el panel compartido: buscador (título o
 * texto) y scroll infinito vía GET /api/notificaciones.
 */
export function NotificationsView({ userId, initialUnread, initialQ }: Props) {
  const [supabase] = useState(() => createClient())
  const router     = useRouter()
  const [selected, setSelected]     = useState<NotifItem | null>(null)
  const [markingAll, setMarkingAll] = useState(false)
  const [unread, setUnread]         = useState(initialUnread)
  const [input, setInput]           = useState(initialQ)
  const q = useDebounced(input.trim())

  const params = { q }
  useSyncSearchParams(params)
  const list = useInfiniteList<Notification>('/api/notificaciones', params)
  const hl   = cleanQuery(q)

  // El callback de tiempo real vive fuera del ciclo de render: refs al día
  const qRef = useRef(q)
  const mutateRef = useRef(list.mutateRows)
  useEffect(() => { qRef.current = q; mutateRef.current = list.mutateRows })

  // Tiempo real por Broadcast (migración 020): el aviso trae { id, module } y la
  // notificación se lee con la sesión (RLS). Sin filtro por módulo: esta tabla
  // solo guarda avisos de los tickets propios, también los de un admin
  useEffect(() => {
    return onBroadcast(supabase, `notifications:${userId}`, async (payload) => {
      const { id } = payload as { id: string }
      const { data } = await supabase
        .from('notifications')
        .select('*')
        .eq('id', id)
        .single()
      if (!data) return
      const row = data as Notification
      if (!row.is_read) setUnread((u) => u + 1)
      // Con búsqueda activa no se mete (podría no coincidir); sin búsqueda va arriba
      if (qRef.current) return
      // Cada aviso llega una sola vez por Broadcast (solo en INSERT)
      mutateRef.current((prev) => prev.some((n) => n.id === row.id) ? prev : [row, ...prev], 1)
    })
  }, [userId, supabase])

  async function markAllRead() {
    setMarkingAll(true)
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false)
    setMarkingAll(false)
    if (error) { toast.error('No se pudieron marcar.'); return }
    setUnread(0)
    list.mutateRows((prev) => prev.map((n) => ({ ...n, is_read: true })))
    toast.success('Todas marcadas como leídas.')
    router.refresh()
  }

  async function openDetail(n: Notification) {
    setSelected(toNotifItem(n))
    if (!n.is_read) {
      await supabase.from('notifications').update({ is_read: true }).eq('id', n.id)
      setUnread((u) => Math.max(0, u - 1))
      list.mutateRows((prev) => prev.map((x) => x.id === n.id ? { ...x, is_read: true } : x))
      router.refresh()
    }
  }

  return (
    <>
      <InfiniteListPanel
        list={list}
        icon={<Bell className="h-5 w-5" />}
        title="Notificaciones"
        subtitle={unread > 0 ? `${unread} sin leer` : 'Todo leído'}
        headerRight={unread > 0 && (
          <Button variant="outline" size="sm" onClick={markAllRead} disabled={markingAll}>
            <Check className="h-3.5 w-3.5 mr-1.5" />
            {markingAll ? 'Marcando…' : 'Marcar todas como leídas'}
          </Button>
        )}
        search={{ value: input, onChange: setInput, placeholder: 'Buscar por folio o palabra clave…' }}
        emptyText={q ? 'Sin coincidencias.' : 'Sin notificaciones'}
      >
        {list.rows.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => openDetail(n)}
            className={cn(
              'block w-full text-left rounded-xl border px-4 py-3 transition-colors',
              n.is_read
                ? 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                : 'border-blue-200 dark:border-blue-900/50 bg-blue-50/40 dark:bg-blue-950/20 hover:border-blue-300',
            )}
          >
            <div className="flex items-start gap-3">
              {!n.is_read && <span className="mt-1.5 h-2 w-2 flex-shrink-0 rounded-full bg-blue-500" />}
              <div className={cn('flex-1 min-w-0', n.is_read && 'pl-5')}>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 leading-snug">
                    <Highlight text={n.title} q={hl} />
                  </p>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <span className="text-xs text-zinc-400">{formatRelative(n.created_at)}</span>
                    <ExternalLink size={11} className="text-zinc-300 dark:text-zinc-600" />
                  </div>
                </div>
                {n.body && (
                  <p className="text-xs text-zinc-500 mt-0.5 line-clamp-2">
                    <Highlight text={snippetAround(n.body, hl)} q={hl} />
                  </p>
                )}
              </div>
            </div>
          </button>
        ))}
      </InfiniteListPanel>

      {selected && (
        <NotifDetailModal item={selected} onClose={() => setSelected(null)} />
      )}
    </>
  )
}

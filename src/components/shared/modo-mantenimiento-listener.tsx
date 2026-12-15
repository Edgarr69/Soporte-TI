'use client'

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { onBroadcast } from '@/lib/realtime'

/** Marca que pone la pantalla del aviso para que este listener no la recargue */
export const AVISO_MANTENIMIENTO_ID = 'aviso-mantenimiento-sistema'

const RECARGA_KEY = 'modo-mantenimiento-recarga'

/** ¿Le toca el bloqueo a esta sesión? El proxy responde 503 si sí. */
async function bloqueado(fresh: boolean) {
  try {
    const res = await fetch(`/api/sistema/estado${fresh ? '?fresh=1' : ''}`, { cache: 'no-store' })
    return res.status === 503
  } catch {
    return false
  }
}

/**
 * Montado en el layout raíz (todas las pantallas, con o sin sesión).
 * Cuando el super_admin prende el modo mantenimiento, la base manda un
 * Broadcast (migración 033) y cada pantalla abierta pregunta al servidor si
 * le toca el bloqueo; si sí, recarga y el proxy le muestra el aviso.
 * El super_admin no se recarga (el proxy lo deja pasar).
 * Respaldo: al volver a la pestaña se revisa una vez (por si el socket se
 * cayó con la laptop suspendida).
 */
export function ModoMantenimientoListener() {
  useEffect(() => {
    const supabase = createClient()
    const enAviso = () => !!document.getElementById(AVISO_MANTENIMIENTO_ID)

    const revisar = async (fresh: boolean) => {
      if (enAviso()) return
      if (await bloqueado(fresh)) {
        sessionStorage.setItem(RECARGA_KEY, String(Date.now()))
        window.location.reload()
      }
    }

    // Si tras recargar no salió el aviso (en producción la recarga pudo caer en
    // otro servidor con el estado viejo en su caché de 5 s), se revisa otra vez
    const recarga = Number(sessionStorage.getItem(RECARGA_KEY) ?? 0)
    sessionStorage.removeItem(RECARGA_KEY)
    const reintento = recarga && Date.now() - recarga < 30_000 && !enAviso()
      ? setTimeout(() => revisar(false), 6_000)
      : undefined

    const off = onBroadcast(supabase, 'sistema_estado', (payload) => {
      if (payload.mantenimiento === true) revisar(true)
    })
    const onVisible = () => { if (document.visibilityState === 'visible') revisar(false) }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      off()
      clearTimeout(reintento)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return null
}

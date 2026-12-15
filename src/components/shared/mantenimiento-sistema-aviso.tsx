'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Lock, LogOut, LayoutDashboard } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { LoginModal } from '@/components/auth/login-modal'
import { onBroadcast } from '@/lib/realtime'
import { AVISO_MANTENIMIENTO_ID } from '@/components/shared/modo-mantenimiento-listener'

const REVISAR_CADA_MS = 20_000

// Posición del indicador dentro de la imagen (1536×1024): centro en
// (845, 864) y ~94 px de diámetro. En la imagen se borró el indicador fijo
// para poner encima este animado.
const SPINNER = { left: '55.01%', top: '84.38%', size: '6.1%' }
const SEGMENTOS = 12

/**
 * Pantalla de "Página en mantenimiento". Al apagarlo el super_admin llega un
 * Broadcast y recarga al instante (respaldo: revisa cada 20 s): como la URL es la original (el
 * proxy solo reescribió), el usuario regresa a donde estaba.
 */
/**
 * sesion: 'ninguna' → candado discreto para que el super_admin inicie sesión;
 * 'bloqueada' → cerrar sesión; 'super' → ir al panel (vista previa).
 */
export function MantenimientoSistemaAviso({ sesion }: { sesion: 'ninguna' | 'bloqueada' | 'super' }) {
  const [login, setLogin] = useState(false)
  const [saliendo, setSaliendo] = useState(false)

  useEffect(() => {
    const supabase = createClient()
    const volver = () =>
      window.location.replace(window.location.pathname === '/mantenimiento-sistema' ? '/' : window.location.href)
    // Al instante: Broadcast de la base al apagarlo (migración 033)
    const off = onBroadcast(supabase, 'sistema_estado', (payload) => {
      if (payload.mantenimiento === false) volver()
    })
    // Respaldo por si el socket se cayó
    const id = setInterval(async () => {
      const { data } = await supabase.from('sistema_estado').select('mantenimiento').maybeSingle()
      if (data && !data.mantenimiento) volver()
    }, REVISAR_CADA_MS)
    return () => { off(); clearInterval(id) }
  }, [])

  async function cerrarSesion() {
    setSaliendo(true)
    try { await createClient().auth.signOut() } catch { /* se redirige igual */ }
    window.location.replace('/')
  }

  return (
    <main id={AVISO_MANTENIMIENTO_ID} className="fixed inset-0 flex items-center justify-center overflow-hidden bg-[#f4f5f9]">
      <h1 className="sr-only">Página en mantenimiento</h1>
      <p className="sr-only">
        Estamos trabajando para brindarte una mejor experiencia. Por favor, espera mientras el administrador
        realiza las actualizaciones necesarias. ¡Gracias por tu paciencia!
      </p>

      {/* Fondo: la misma imagen desenfocada para que no queden franjas lisas a los lados */}
      <Image
        src="/mantenimiento-sistema.webp"
        alt=""
        fill
        unoptimized
        aria-hidden
        className="pointer-events-none select-none scale-110 object-cover opacity-60 blur-2xl"
      />

      <div className="relative aspect-[3/2] w-full max-w-[min(100vw,150dvh)] shadow-2xl">
        <Image
          src="/mantenimiento-sistema.webp"
          alt=""
          fill
          priority
          unoptimized
          sizes="(max-width: 1536px) 100vw, 1536px"
          className="select-none object-contain"
          draggable={false}
        />

        {/* Indicador girando, sobre el lugar del indicador original */}
        <div
          role="status"
          aria-label="Cargando"
          className="absolute -translate-x-1/2 -translate-y-1/2 aspect-square animate-[spin_1.1s_steps(12)_infinite] motion-reduce:animate-none"
          style={{ left: SPINNER.left, top: SPINNER.top, width: SPINNER.size }}
        >
          {Array.from({ length: SEGMENTOS }, (_, i) => (
            <span
              key={i}
              className="absolute left-1/2 top-0 h-[27%] w-[10%] rounded-full bg-[#1c2d5a]"
              style={{
                transform: `translateX(-50%) rotate(${i * (360 / SEGMENTOS)}deg)`,
                transformOrigin: '50% 185%',
                opacity: 0.12 + (0.88 * (i + 1)) / SEGMENTOS,
              }}
            />
          ))}
        </div>
      </div>

      {sesion === 'ninguna' && (
        <>
          <button
            type="button"
            onClick={() => setLogin(true)}
            title="Acceso administrador"
            aria-label="Acceso administrador"
            className="absolute bottom-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/40 text-zinc-500 transition-colors hover:bg-white/90 hover:text-zinc-700"
          >
            <Lock className="h-3.5 w-3.5" />
          </button>
          <LoginModal isOpen={login} onClose={() => setLogin(false)} />
        </>
      )}

      {sesion === 'bloqueada' && (
        <button
          type="button"
          onClick={cerrarSesion}
          disabled={saliendo}
          className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 rounded-full border border-zinc-300 bg-white/80 px-3 py-1.5 text-xs text-zinc-600 shadow-sm backdrop-blur hover:bg-white disabled:opacity-60"
        >
          <LogOut className="h-3.5 w-3.5" />
          {saliendo ? 'Saliendo…' : 'Cerrar sesión'}
        </button>
      )}

      {sesion === 'super' && (
        <Link
          href="/admin"
          className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 rounded-full bg-[#1c2d5a] px-3 py-1.5 text-xs text-white shadow-sm hover:bg-[#25397a]"
        >
          <LayoutDashboard className="h-3.5 w-3.5" />
          Ir al panel
        </Link>
      )}
    </main>
  )
}

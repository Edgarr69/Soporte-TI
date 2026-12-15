'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Construction, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { setModoMantenimiento } from '@/actions/sistema'
import { cn } from '@/lib/utils'

/**
 * Control del modo mantenimiento (solo super_admin, en el layout admin).
 * Apagado: botón discreto. Encendido: franja roja visible en todas las
 * pantallas admin para no olvidarlo, con el botón para desactivarlo.
 */
export function ModoMantenimientoControl({ activo }: { activo: boolean }) {
  const router = useRouter()
  const [confirmar, setConfirmar] = useState(false)
  const [guardando, setGuardando] = useState(false)

  async function cambiar(valor: boolean) {
    setGuardando(true)
    const r = await setModoMantenimiento(valor)
    setGuardando(false)
    setConfirmar(false)
    if ('error' in r) { toast.error(r.error); return }
    toast.success(valor
      ? 'Modo mantenimiento activado: solo tú puedes usar el sistema.'
      : 'Modo mantenimiento desactivado: el sistema está abierto otra vez.')
    router.refresh()
  }

  if (activo) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-300 bg-red-600 px-4 py-2 text-sm text-white">
        <span className="flex items-center gap-2 font-medium">
          <Construction className="h-4 w-4 shrink-0" />
          Modo mantenimiento ACTIVO — nadie más puede entrar ni levantar tickets.
        </span>
        <Button size="sm" variant="secondary" className="h-7 text-xs" disabled={guardando} onClick={() => cambiar(false)}>
          {guardando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Desactivar'}
        </Button>
      </div>
    )
  }

  return (
    <div className={cn(
      'flex flex-wrap items-center justify-end gap-2 px-4 pt-2 text-xs',
      confirmar && 'border-b border-amber-200 bg-amber-50 pb-2 dark:border-amber-900/50 dark:bg-amber-950/30',
    )}>
      {confirmar ? (
        <>
          <span className="text-amber-800 dark:text-amber-300">
            Todos (incluidos los admins) verán &quot;Página en mantenimiento&quot; y no podrán levantar ni modificar nada. ¿Activar?
          </span>
          <Button size="sm" variant="destructive" className="h-7 text-xs" disabled={guardando} onClick={() => cambiar(true)}>
            {guardando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Sí, activar'}
          </Button>
          <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={guardando} onClick={() => setConfirmar(false)}>
            Cancelar
          </Button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmar(true)}
          className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-700 px-2.5 py-1 text-zinc-500 hover:border-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
        >
          <Construction className="h-3.5 w-3.5" />
          Modo mantenimiento
        </button>
      )}
    </div>
  )
}

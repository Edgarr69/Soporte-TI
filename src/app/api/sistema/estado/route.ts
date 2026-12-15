import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * GET /api/sistema/estado — sonda del modo mantenimiento para pantallas ya
 * abiertas (ModoMantenimientoListener). Si el modo está activo y quien
 * pregunta no es super_admin, el proxy responde 503 antes de llegar aquí;
 * llegar aquí significa "puedes seguir". Con ?fresh=1 el proxy relee el
 * estado sin esperar su caché.
 */
export async function GET() {
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
}

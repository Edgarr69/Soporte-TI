import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// ─── Modo mantenimiento del sistema (migración 030) ───────
// Mientras está activo, todos menos el super_admin ven
// /mantenimiento-sistema (con o sin sesión) y las Server Actions / API
// responden 503.
// El estado se guarda unos segundos en memoria para no consultar la base
// en cada request; el rol solo se consulta mientras está activo.

const MANT_CACHE_MS = 5_000
let mantCache: { activo: boolean; at: number } | null = null

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'placeholder-anon-key',
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Refresca el token de sesión en cada request.
  // IMPORTANTE: no eliminar este getClaims() — es lo que activa el refresh.
  // Con asymmetric JWT signing keys valida la firma localmente (sin llamada
  // de red a Supabase Auth); con el secreto legacy HS256 cae de vuelta a
  // validación en el servidor, así que es seguro en ambos modos.
  const { data: claimsData } = await supabase.auth.getClaims()

  const userId = claimsData?.claims?.sub
  const { pathname } = request.nextUrl
  if (pathname === '/mantenimiento-sistema') return supabaseResponse

  // La sonda de pantallas abiertas (/api/sistema/estado?fresh=1, tras el
  // Broadcast de la migración 033) relee el estado sin esperar la caché
  const forzar = pathname === '/api/sistema/estado' && request.nextUrl.searchParams.has('fresh')
  if (forzar || !mantCache || Date.now() - mantCache.at > MANT_CACHE_MS) {
    const { data } = await supabase.from('sistema_estado').select('mantenimiento').maybeSingle()
    mantCache = { activo: !!data?.mantenimiento, at: Date.now() }
  }
  if (!mantCache.activo) return supabaseResponse

  // Activo: solo pasa el super_admin. Sin sesión también se ve el aviso
  // (trae un botón discreto para que el super_admin inicie sesión).
  // getClaims() solo valida la firma del JWT: tras cerrar sesión (p. ej. en
  // otro dominio o pestaña) el token sigue siendo válido hasta 1 h aunque la
  // sesión ya no exista. Para dejar pasar a alguien durante el bloqueo se
  // confirma contra Supabase Auth con getUser(), que rechaza sesiones cerradas.
  if (userId) {
    const { data: authData } = await supabase.auth.getUser()
    if (authData?.user?.id === userId) {
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', userId).maybeSingle()
      if (profile?.role === 'super_admin') return supabaseResponse
    }
  }

  // Bloqueado: Server Actions y API reciben 503; las páginas, el aviso
  let blocked: NextResponse
  if (request.headers.get('next-action') || pathname.startsWith('/api/')) {
    blocked = NextResponse.json(
      { error: 'El sistema está en mantenimiento. Intenta más tarde.' },
      { status: 503, headers: { 'Retry-After': '60' } },
    )
  } else {
    blocked = NextResponse.rewrite(new URL('/mantenimiento-sistema', request.url), { status: 503 })
  }
  // Conservar las cookies de sesión que haya refrescado getClaims()
  supabaseResponse.cookies.getAll().forEach((c) => blocked.cookies.set(c))
  blocked.headers.set('Cache-Control', 'no-store')
  return blocked
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}

// Fecha de reporte/solicitud: se permite registrar con hasta 15 días de atraso
// en los tres módulos (Sistemas, Mantenimiento, Seguridad e Higiene).
// Todas las fechas se calculan en hora de Tijuana, B.C. (toISOString es UTC
// y por la tarde-noche daba "mañana").

/** Zona horaria de la planta (Tijuana, B.C. — incluye horario de verano) */
export const APP_TIMEZONE = 'America/Tijuana'

export const MAX_DIAS_ATRAS = 15

export function mxDateISO(d: Date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIMEZONE }).format(d)
}

export function todayISO() {
  return mxDateISO(new Date())
}

export function minFechaISO() {
  return mxDateISO(new Date(Date.now() - MAX_DIAS_ATRAS * 24 * 60 * 60 * 1000))
}

/** Devuelve un mensaje de error o null si la fecha es válida. */
export function validarFechaReporte(fecha: string | null | undefined): string | null {
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return 'Indica una fecha válida.'
  if (fecha < minFechaISO()) return `La fecha no puede ser de hace más de ${MAX_DIAS_ATRAS} días.`
  if (fecha > todayISO()) return 'La fecha no puede ser posterior a hoy.'
  return null
}

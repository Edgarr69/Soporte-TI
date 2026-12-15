/**
 * Días de descanso obligatorio en México (Ley Federal del Trabajo, art. 74).
 * Se usan para precargar el calendario laboral de Mantenimiento como días
 * inhábiles. Fechas en formato YYYY-MM-DD.
 */

function iso(y: number, m: number, d: number) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** n-ésimo lunes (1 = primero) del mes `m` (1–12) */
function nthMonday(y: number, m: number, n: number) {
  const dow   = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()   // 0 = domingo
  const first = 1 + ((8 - dow) % 7)                             // primer lunes
  return iso(y, m, first + (n - 1) * 7)
}

export function festivosOficiales(year: number): { fecha: string; nota: string }[] {
  const list = [
    { fecha: iso(year, 1, 1),         nota: 'Año Nuevo' },
    { fecha: nthMonday(year, 2, 1),   nota: 'Día de la Constitución' },
    { fecha: nthMonday(year, 3, 3),   nota: 'Natalicio de Benito Juárez' },
    { fecha: iso(year, 5, 1),         nota: 'Día del Trabajo' },
    { fecha: iso(year, 9, 16),        nota: 'Día de la Independencia' },
    { fecha: nthMonday(year, 11, 3),  nota: 'Revolución Mexicana' },
    { fecha: iso(year, 12, 25),       nota: 'Navidad' },
  ]
  // Transmisión del Poder Ejecutivo Federal: 1 de octubre cada seis años (2024, 2030…)
  if (year >= 2024 && (year - 2024) % 6 === 0) list.push({ fecha: iso(year, 10, 1), nota: 'Transmisión del Poder Ejecutivo' })
  return list.sort((a, b) => a.fecha.localeCompare(b.fecha))
}

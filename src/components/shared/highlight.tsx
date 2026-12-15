/**
 * Resaltado de coincidencias del buscador en los paneles de lista.
 * `cleanQuery` aplica la misma limpieza que el servidor hace antes de
 * pasar la búsqueda a PostgREST (sin comodines ni sintaxis de filtros).
 */

export function cleanQuery(q: string) {
  return q.replace(/[%_,()"\\*]/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Resalta las coincidencias (sin distinguir mayúsculas) de `q` dentro de `text` */
export function Highlight({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>
  const re = new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi')
  return (
    <>
      {text.split(re).map((part, i) =>
        i % 2 === 1
          ? <mark key={i} className="rounded bg-yellow-200 px-0.5 text-zinc-900 dark:bg-yellow-500/40 dark:text-yellow-50">{part}</mark>
          : part,
      )}
    </>
  )
}

/**
 * Para textos largos recortados a pocas líneas: si la coincidencia queda
 * más adelante, devuelve el fragmento alrededor de ella para que se vea
 */
export function snippetAround(text: string, q: string) {
  if (!q) return text
  const idx = text.toLowerCase().indexOf(q.toLowerCase())
  if (idx < 80) return text
  return '…' + text.slice(idx - 60)
}

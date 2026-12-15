import { APP_TIMEZONE } from '@/lib/fecha-reporte'

// El servidor corre en UTC; el saludo debe usar la hora local de Tijuana.
export function greetingForNow(): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: APP_TIMEZONE,
    }).format(new Date()),
  )
  return hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches'
}

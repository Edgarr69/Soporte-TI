-- ─────────────────────────────────────────────────────────────
-- 026 — Tiempos de Mantenimiento en horario laboral (06:00–16:00 Tijuana)
--
-- Antes los tiempos de asignación y resolución contaban horas de reloj
-- (24 h al día, noches incluidas), lo que inflaba los promedios del
-- dashboard. Ahora solo cuentan los minutos dentro del horario de
-- Mantenimiento: 06:00 a 16:00, hora de Tijuana.
--
--   1. mant_minutos_laborales(desde, hasta): minutos dentro del horario.
--   2. Trigger que calcula assignment_time_minutes (created_at → assigned_at)
--      y resolution_time_minutes (created_at → finished_at) en cada
--      INSERT/UPDATE — la base de datos es la única fuente del cálculo.
--   3. Recalcula las solicitudes existentes.
-- ─────────────────────────────────────────────────────────────

-- ── 1. Minutos dentro del horario laboral ────────────────────

CREATE OR REPLACE FUNCTION public.mant_minutos_laborales(p_desde timestamptz, p_hasta timestamptz)
RETURNS integer
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE WHEN p_desde IS NULL OR p_hasta IS NULL THEN NULL
              WHEN p_hasta <= p_desde THEN 0
         ELSE round(coalesce(sum(greatest(0, extract(epoch FROM
                least(p_hasta,    ((s.d0 + i) + time '16:00') AT TIME ZONE 'America/Tijuana')
              - greatest(p_desde, ((s.d0 + i) + time '06:00') AT TIME ZONE 'America/Tijuana')))), 0) / 60)::int
         END
  FROM (SELECT (p_desde AT TIME ZONE 'America/Tijuana')::date AS d0,
               (p_hasta AT TIME ZONE 'America/Tijuana')::date AS d1) s
  CROSS JOIN LATERAL generate_series(0, greatest(coalesce(s.d1 - s.d0, 0), 0)) AS i
$$;

-- ── 2. Trigger de tiempos ────────────────────────────────────

CREATE OR REPLACE FUNCTION public.mant_calcular_tiempos()
RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.assignment_time_minutes := CASE
    WHEN NEW.assigned_at IS NULL THEN NULL
    ELSE mant_minutos_laborales(NEW.created_at, NEW.assigned_at) END;

  -- Solo una solicitud terminada tiene tiempo de resolución
  NEW.resolution_time_minutes := CASE
    WHEN NEW.status = 'terminado' AND NEW.finished_at IS NOT NULL
      THEN mant_minutos_laborales(NEW.created_at, NEW.finished_at)
    ELSE NULL END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_maintenance_tiempos ON public.maintenance_tickets;
CREATE TRIGGER trg_maintenance_tiempos
  BEFORE INSERT OR UPDATE ON public.maintenance_tickets
  FOR EACH ROW EXECUTE FUNCTION public.mant_calcular_tiempos();

-- ── 3. Recalcular lo existente ───────────────────────────────
-- Sin disparar notificaciones ni mover updated_at

ALTER TABLE public.maintenance_tickets DISABLE TRIGGER trg_notify_maintenance_status;
ALTER TABLE public.maintenance_tickets DISABLE TRIGGER trg_maintenance_updated_at;

UPDATE public.maintenance_tickets SET status = status;

ALTER TABLE public.maintenance_tickets ENABLE TRIGGER trg_maintenance_updated_at;
ALTER TABLE public.maintenance_tickets ENABLE TRIGGER trg_notify_maintenance_status;

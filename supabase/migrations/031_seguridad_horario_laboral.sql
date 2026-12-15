-- ─────────────────────────────────────────────────────────────
-- 031 — Tiempos de Seguridad e Higiene en horario laboral
--
-- Antes changeSeguridadStatus / syncSeguridadFromMaintenance calculaban
-- first_response_minutes y resolution_time_minutes con reloj corrido
-- (noches, fines de semana y festivos). Ahora los calcula un trigger:
--   · base lunes a viernes 08:00–17:00 America/Tijuana
--   · mismo calendario que Mantenimiento (mant_calendario): 'inhabil' no
--     cuenta; 'extra' cuenta con el horario capturado ese día
--   · first_response = created_at → reviewed_at
--   · resolution     = created_at → finished_at, solo si status='terminado'
-- Al cambiar el calendario se recalculan también los reportes que cruzan
-- esa fecha, sin mover updated_at (mismo guard que en Mantenimiento).
-- Al aplicarla no había reportes (seguridad_tickets vacía).
-- ─────────────────────────────────────────────────────────────

-- Minutos laborales con horario base configurable y el calendario común
CREATE OR REPLACE FUNCTION public.minutos_laborales_calendario(
  p_desde timestamptz, p_hasta timestamptz, p_ini time, p_fin time)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN p_desde IS NULL OR p_hasta IS NULL THEN NULL
              WHEN p_hasta <= p_desde THEN 0
         ELSE round(coalesce(sum(greatest(0, extract(epoch FROM
                least(p_hasta,    (dd.d + v.fin) AT TIME ZONE 'America/Tijuana')
              - greatest(p_desde, (dd.d + v.ini) AT TIME ZONE 'America/Tijuana')))), 0) / 60)::int
         END
  FROM (SELECT (p_desde AT TIME ZONE 'America/Tijuana')::date AS d0,
               (p_hasta AT TIME ZONE 'America/Tijuana')::date AS d1) s
  CROSS JOIN LATERAL generate_series(0, greatest(coalesce(s.d1 - s.d0, 0), 0)) AS i
  CROSS JOIN LATERAL (SELECT s.d0 + i AS d) dd
  LEFT JOIN mant_calendario c ON c.fecha = dd.d
  CROSS JOIN LATERAL (SELECT
      CASE WHEN c.tipo = 'inhabil' THEN NULL
           WHEN c.tipo = 'extra'   THEN c.hora_inicio
           WHEN extract(isodow FROM dd.d) <= 5 THEN p_ini END AS ini,
      CASE WHEN c.tipo = 'inhabil' THEN NULL
           WHEN c.tipo = 'extra'   THEN c.hora_fin
           WHEN extract(isodow FROM dd.d) <= 5 THEN p_fin END AS fin) v
  WHERE v.ini IS NOT NULL
$$;

CREATE OR REPLACE FUNCTION public.seg_minutos_laborales(p_desde timestamptz, p_hasta timestamptz)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT minutos_laborales_calendario(p_desde, p_hasta, time '08:00', time '17:00')
$$;

-- Trigger de cálculo
CREATE OR REPLACE FUNCTION public.seg_calcular_tiempos()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.first_response_minutes := CASE WHEN NEW.reviewed_at IS NOT NULL
    THEN seg_minutos_laborales(NEW.created_at, NEW.reviewed_at) END;
  NEW.resolution_time_minutes := CASE WHEN NEW.status = 'terminado' AND NEW.finished_at IS NOT NULL
    THEN seg_minutos_laborales(NEW.created_at, NEW.finished_at) END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_seguridad_tiempos ON public.seguridad_tickets;
CREATE TRIGGER trg_seguridad_tiempos
  BEFORE INSERT OR UPDATE ON public.seguridad_tickets
  FOR EACH ROW EXECUTE FUNCTION public.seg_calcular_tiempos();

-- updated_at no se mueve en recálculos (mismo guard que maintenance_tickets)
DROP TRIGGER IF EXISTS trg_seguridad_tickets_updated_at ON public.seguridad_tickets;
CREATE TRIGGER trg_seguridad_tickets_updated_at
  BEFORE UPDATE ON public.seguridad_tickets
  FOR EACH ROW
  WHEN (current_setting('app.recalculo_tiempos', true) IS DISTINCT FROM 'on')
  EXECUTE FUNCTION public.seguridad_touch_updated_at();

-- Recalcular reportes que cruzan una fecha del calendario
CREATE OR REPLACE FUNCTION public.seg_recalcular_tiempos_fecha(p_fecha date)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM set_config('app.recalculo_tiempos', 'on', true);
  UPDATE seguridad_tickets
     SET status = status
   WHERE (reviewed_at IS NOT NULL OR finished_at IS NOT NULL)
     AND (created_at AT TIME ZONE 'America/Tijuana')::date <= p_fecha
     AND (greatest(reviewed_at, finished_at) AT TIME ZONE 'America/Tijuana')::date >= p_fecha;
  PERFORM set_config('app.recalculo_tiempos', 'off', true);
END;
$$;

-- El trigger del calendario ahora recalcula Mantenimiento y Seguridad
CREATE OR REPLACE FUNCTION public.mant_calendario_recalcular()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM mant_recalcular_tiempos_fecha(OLD.fecha);
    PERFORM seg_recalcular_tiempos_fecha(OLD.fecha);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND (TG_OP = 'INSERT' OR NEW.fecha IS DISTINCT FROM OLD.fecha) THEN
    PERFORM mant_recalcular_tiempos_fecha(NEW.fecha);
    PERFORM seg_recalcular_tiempos_fecha(NEW.fecha);
  END IF;
  RETURN NULL;
END;
$$;

-- Nada de esto se llama por RPC
REVOKE EXECUTE ON FUNCTION public.minutos_laborales_calendario(timestamptz, timestamptz, time, time) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.seg_minutos_laborales(timestamptz, timestamptz)                   FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.seg_calcular_tiempos()                                          FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.seg_recalcular_tiempos_fecha(date)                              FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.mant_calendario_recalcular()                                    FROM PUBLIC, anon, authenticated;

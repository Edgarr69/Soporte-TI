-- ─────────────────────────────────────────────────────────────
-- 028 — Permisos de las funciones de tiempos de Mantenimiento
--
-- El advisor de Supabase marcó mant_minutos_laborales y
-- mant_calendario_recalcular (SECURITY DEFINER, migración 027) como
-- ejecutables vía RPC por anon/authenticated: la primera dejaba leer el
-- calendario laboral a cualquiera.
--
-- mant_calcular_tiempos (trigger de maintenance_tickets) corre con el rol
-- de quien actualiza la solicitud y llama a mant_minutos_laborales; se
-- vuelve SECURITY DEFINER para poder quitarle EXECUTE a los roles de API
-- sin romper los UPDATE. Las funciones de trigger no requieren EXECUTE del
-- usuario que dispara el trigger.
-- ─────────────────────────────────────────────────────────────

ALTER FUNCTION public.mant_calcular_tiempos() SECURITY DEFINER;

REVOKE EXECUTE ON FUNCTION public.mant_minutos_laborales(timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.mant_calendario_recalcular()                    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.mant_calcular_tiempos()                         FROM PUBLIC, anon, authenticated;

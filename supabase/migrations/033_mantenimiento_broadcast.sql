-- ─────────────────────────────────────────────────────────────
-- 033 — Modo mantenimiento al instante en pantallas abiertas
--
-- Al cambiar sistema_estado.mantenimiento se manda un aviso Broadcast
-- (mismo mecanismo que la migración 020, sin sondeo del WAL) al tópico
-- público 'sistema_estado' con { mantenimiento }. El dato ya es público
-- (sistema_estado se lee como anon), así que el canal no expone nada.
-- El cliente (ModoMantenimientoListener en el layout raíz) pregunta al
-- servidor si le toca el bloqueo y recarga: el proxy decide quién pasa.
-- ─────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.broadcast_sistema_estado()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM realtime.send(
    jsonb_build_object('mantenimiento', NEW.mantenimiento),
    'insert',
    'sistema_estado',
    false
  );
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- Un fallo de Realtime nunca debe impedir cambiar el modo
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.broadcast_sistema_estado() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_broadcast_sistema_estado ON sistema_estado;
CREATE TRIGGER trg_broadcast_sistema_estado
  AFTER UPDATE OF mantenimiento ON sistema_estado
  FOR EACH ROW
  WHEN (OLD.mantenimiento IS DISTINCT FROM NEW.mantenimiento)
  EXECUTE FUNCTION broadcast_sistema_estado();

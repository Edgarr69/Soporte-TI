-- ─────────────────────────────────────────────────────────────
-- 030 — Modo mantenimiento del sistema ("Página en mantenimiento")
--
-- Solo el super_admin lo activa/desactiva. Mientras está activo, el proxy
-- (src/proxy.ts) muestra /mantenimiento-sistema a todos los demás roles
-- (incluidos los admins) y responde 503 a sus Server Actions y /api.
-- Como respaldo, la base de datos rechaza la creación de tickets,
-- solicitudes y reportes de cualquiera que no sea super_admin.
-- ─────────────────────────────────────────────────────────────

-- Fila única con el estado
CREATE TABLE public.sistema_estado (
  id              boolean     PRIMARY KEY DEFAULT true CHECK (id),
  mantenimiento   boolean     NOT NULL DEFAULT false,
  actualizado_por uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  actualizado_at  timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.sistema_estado (id, mantenimiento) VALUES (true, false);

ALTER TABLE public.sistema_estado ENABLE ROW LEVEL SECURITY;

-- Cualquiera puede saber si el sistema está en mantenimiento (lo lee el
-- proxy en cada request, incluso sin sesión, y la pantalla de aviso)
CREATE POLICY sistema_estado_select ON public.sistema_estado
  FOR SELECT TO anon, authenticated USING (true);

-- Solo el super_admin lo cambia
CREATE POLICY sistema_estado_update ON public.sistema_estado
  FOR UPDATE TO authenticated
  USING (public.current_user_role() = 'super_admin')
  WITH CHECK (public.current_user_role() = 'super_admin');

REVOKE INSERT, DELETE, TRUNCATE ON public.sistema_estado FROM anon, authenticated;
REVOKE UPDATE ON public.sistema_estado FROM anon;

-- Respaldo en la base: no se crean tickets/solicitudes/reportes durante el
-- mantenimiento salvo el super_admin. auth.uid() nulo = service role o
-- procesos internos (no los usa un usuario directamente).
CREATE OR REPLACE FUNCTION public.bloquear_en_mantenimiento()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND COALESCE((SELECT mantenimiento FROM sistema_estado WHERE id), false)
     AND COALESCE((SELECT role FROM profiles WHERE id = auth.uid()), '') <> 'super_admin'
  THEN
    RAISE EXCEPTION 'El sistema está en mantenimiento. Intenta más tarde.'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.bloquear_en_mantenimiento() FROM PUBLIC, anon, authenticated;

-- Prefijo 00 para que corra antes que los demás BEFORE INSERT (folio, tiempos)
CREATE TRIGGER trg_00_bloqueo_mantenimiento BEFORE INSERT ON public.tickets
  FOR EACH ROW EXECUTE FUNCTION public.bloquear_en_mantenimiento();
CREATE TRIGGER trg_00_bloqueo_mantenimiento BEFORE INSERT ON public.maintenance_tickets
  FOR EACH ROW EXECUTE FUNCTION public.bloquear_en_mantenimiento();
CREATE TRIGGER trg_00_bloqueo_mantenimiento BEFORE INSERT ON public.seguridad_tickets
  FOR EACH ROW EXECUTE FUNCTION public.bloquear_en_mantenimiento();

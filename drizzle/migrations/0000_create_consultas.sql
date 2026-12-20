CREATE TABLE public.consultas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL,
  telefono text NOT NULL,
  tipo text NOT NULL,
  ubicacion text NOT NULL,
  descripcion text NOT NULL DEFAULT '',
  origen text NOT NULL DEFAULT 'contacto',
  detalle text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.consultas ENABLE ROW LEVEL SECURITY;
CREATE INDEX consultas_created_at_idx ON public.consultas (created_at DESC);

CREATE TABLE public.consulta_limites (
  ip_hash text NOT NULL,
  ventana timestamptz NOT NULL,
  cantidad integer NOT NULL DEFAULT 1,
  PRIMARY KEY (ip_hash, ventana)
);
ALTER TABLE public.consulta_limites ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.registrar_intento_consulta(p_ip_hash text)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.consulta_limites (ip_hash, ventana)
  VALUES (p_ip_hash, date_trunc('hour', now()))
  ON CONFLICT (ip_hash, ventana) DO UPDATE SET cantidad = public.consulta_limites.cantidad + 1
  RETURNING cantidad;
$$;
REVOKE EXECUTE ON FUNCTION public.registrar_intento_consulta(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_intento_consulta(text) TO service_role;
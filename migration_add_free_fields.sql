-- ============================================================
-- MIGRACIÓN: agregar columnas para clientes y productos ad-hoc
-- Ejecutar en Supabase SQL Editor si ya tenés el schema creado
-- ============================================================

-- quotes: client_id ahora es opcional (cliente ad-hoc por nombre)
ALTER TABLE public.quotes
  ALTER COLUMN client_id DROP NOT NULL;

ALTER TABLE public.quotes
  ADD COLUMN IF NOT EXISTS client_name_free TEXT;

-- quote_items: product_id ahora es opcional (ítem manual sin DB)
ALTER TABLE public.quote_items
  ALTER COLUMN product_id DROP NOT NULL;

ALTER TABLE public.quote_items
  ADD COLUMN IF NOT EXISTS product_name_free TEXT;

ALTER TABLE public.quote_items
  ADD COLUMN IF NOT EXISTS unit TEXT DEFAULT 'un';

-- ============================================================
-- MIGRACIÓN: Campos para el nuevo formato de PDF de presupuesto
-- Ejecutar en Supabase SQL Editor
-- ============================================================

-- 1. Agregar teléfono y email a clientes
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT;

-- 2. Agregar descripción a quote_items (texto largo para describir el trabajo)
ALTER TABLE public.quote_items
  ADD COLUMN IF NOT EXISTS description TEXT;

-- 3. Tabla de configuración de la empresa (admin)
CREATE TABLE IF NOT EXISTS public.company_settings (
  id BIGSERIAL PRIMARY KEY,
  company_name TEXT NOT NULL DEFAULT 'Herrería Dariza',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  logo_url TEXT DEFAULT '',
  deposit_pct NUMERIC DEFAULT 60,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Insertar configuración por defecto
INSERT INTO public.company_settings (company_name, phone, email, deposit_pct)
VALUES ('Herrería Dariza', '1171486478', 'herreria.ariza@gmail.com', 60)
ON CONFLICT DO NOTHING;

-- RLS para company_settings
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "company_settings_select" ON public.company_settings
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "company_settings_update" ON public.company_settings
  FOR UPDATE TO authenticated
  USING (public.get_my_role() = 'admin')
  WITH CHECK (public.get_my_role() = 'admin');

-- 4. Agregar campo seña/depósito al quote (porcentaje de depósito personalizado por presupuesto)
ALTER TABLE public.quotes
  ADD COLUMN IF NOT EXISTS deposit_pct NUMERIC DEFAULT 60;

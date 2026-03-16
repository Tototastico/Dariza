-- ============================================================
-- DARIZA - Schema SQL para Supabase
-- Ejecutar en: Supabase Dashboard → SQL Editor → New Query
-- ============================================================

-- ============================================================
-- 1. PROFILES (extiende auth.users con name y role)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'tecnico' CHECK (role IN ('admin', 'oficina', 'tecnico')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Trigger: crear profile automáticamente al registrar un usuario
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO public.profiles (id, name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'role', 'tecnico')
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- 2. CLIENTS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.clients (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  contact TEXT,
  cuit TEXT,
  address TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 3. PRODUCTS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.products (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  sku TEXT,
  unit TEXT NOT NULL,
  category TEXT,
  specification TEXT,
  standard_length NUMERIC,
  weight_per_meter NUMERIC,
  extra_cut_cost NUMERIC DEFAULT 0,
  current_price NUMERIC DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 4. SUPPLIERS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.suppliers (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL
);

-- ============================================================
-- 5. PRODUCT PRICES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.product_prices (
  id BIGSERIAL PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  supplier_id BIGINT REFERENCES public.suppliers(id) ON DELETE SET NULL,
  price NUMERIC NOT NULL,
  currency TEXT DEFAULT 'ARS',
  valid_from TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 6. LABOR RATES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.labor_rates (
  id BIGSERIAL PRIMARY KEY,
  role_name TEXT NOT NULL UNIQUE,
  rate_per_hour NUMERIC NOT NULL,
  rate_per_day NUMERIC NOT NULL
);

-- ============================================================
-- 7. WORK TEMPLATES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.work_templates (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT,
  inputs_schema JSONB NOT NULL DEFAULT '[]',
  options_schema JSONB NOT NULL DEFAULT '[]',
  settings JSONB NOT NULL DEFAULT '{"margin": 30, "extras": 10}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 8. TEMPLATE ITEMS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.template_items (
  id BIGSERIAL PRIMARY KEY,
  template_id BIGINT NOT NULL REFERENCES public.work_templates(id) ON DELETE CASCADE,
  product_id BIGINT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  formula TEXT NOT NULL,
  waste_factor NUMERIC DEFAULT 1.0,
  rounding_rule TEXT DEFAULT 'none' CHECK (rounding_rule IN ('none', 'ceil', 'floor', 'round'))
);

-- ============================================================
-- 9. TEMPLATE LABOR RULES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.template_labor_rules (
  id BIGSERIAL PRIMARY KEY,
  template_id BIGINT NOT NULL REFERENCES public.work_templates(id) ON DELETE CASCADE,
  role_name TEXT NOT NULL,
  formula_hours TEXT NOT NULL
);

-- ============================================================
-- 10. QUOTES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.quotes (
  id BIGSERIAL PRIMARY KEY,
  client_id BIGINT REFERENCES public.clients(id) ON DELETE RESTRICT,  -- nullable: allows free-text client
  client_name_free TEXT,  -- used when client_id is null
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  project_name TEXT NOT NULL,
  project_address TEXT,
  status TEXT NOT NULL DEFAULT 'borrador' CHECK (
    status IN ('borrador', 'enviado', 'visto', 'aceptado', 'rechazado', 'expirado', 'en producción', 'finalizado')
  ),
  notes TEXT,
  internal_notes TEXT,
  extras_pct NUMERIC DEFAULT 10,
  freight_cost NUMERIC DEFAULT 0,
  margin_pct NUMERIC DEFAULT 30,
  total_cost NUMERIC DEFAULT 0,
  final_price NUMERIC DEFAULT 0,
  version INTEGER DEFAULT 1,
  parent_quote_id BIGINT REFERENCES public.quotes(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Trigger: actualizar updated_at automáticamente
CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS quotes_updated_at ON public.quotes;
CREATE TRIGGER quotes_updated_at
  BEFORE UPDATE ON public.quotes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- ============================================================
-- 11. QUOTE ITEMS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.quote_items (
  id BIGSERIAL PRIMARY KEY,
  quote_id BIGINT NOT NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
  product_id BIGINT REFERENCES public.products(id) ON DELETE SET NULL,  -- nullable: allows ad-hoc items
  product_name_free TEXT,  -- used when product_id is null
  unit TEXT DEFAULT 'un',
  calculated_qty NUMERIC NOT NULL,
  adjusted_qty NUMERIC NOT NULL,
  unit_cost NUMERIC NOT NULL,
  is_override BOOLEAN DEFAULT FALSE
);

-- ============================================================
-- 12. QUOTE LABOR
-- ============================================================
CREATE TABLE IF NOT EXISTS public.quote_labor (
  id BIGSERIAL PRIMARY KEY,
  quote_id BIGINT NOT NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
  role_name TEXT NOT NULL,
  calculated_hours NUMERIC NOT NULL,
  adjusted_hours NUMERIC NOT NULL,
  hourly_rate NUMERIC NOT NULL
);

-- ============================================================
-- 13. QUOTE HISTORY
-- ============================================================
CREATE TABLE IF NOT EXISTS public.quote_history (
  id BIGSERIAL PRIMARY KEY,
  quote_id BIGINT NOT NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  changes JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.labor_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.template_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.template_labor_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_labor ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_history ENABLE ROW LEVEL SECURITY;

-- Helper function: obtener el rol del usuario actual
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

-- ============================================================
-- POLICIES: PROFILES
-- ============================================================
-- Cualquier usuario autenticado puede ver todos los perfiles (necesario para mostrar nombres)
CREATE POLICY "profiles_select_all" ON public.profiles
  FOR SELECT TO authenticated USING (true);

-- Cada usuario puede actualizar solo su propio perfil
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- Admin puede actualizar cualquier perfil (para cambiar roles)
CREATE POLICY "profiles_update_admin" ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.get_my_role() = 'admin')
  WITH CHECK (public.get_my_role() = 'admin');

-- ============================================================
-- POLICIES: CLIENTS
-- ============================================================
CREATE POLICY "clients_select" ON public.clients
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "clients_insert" ON public.clients
  FOR INSERT TO authenticated
  WITH CHECK (public.get_my_role() IN ('admin', 'oficina'));

CREATE POLICY "clients_update" ON public.clients
  FOR UPDATE TO authenticated
  USING (public.get_my_role() IN ('admin', 'oficina'))
  WITH CHECK (public.get_my_role() IN ('admin', 'oficina'));

CREATE POLICY "clients_delete" ON public.clients
  FOR DELETE TO authenticated
  USING (public.get_my_role() = 'admin');

-- ============================================================
-- POLICIES: PRODUCTS
-- ============================================================
CREATE POLICY "products_select" ON public.products
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "products_insert" ON public.products
  FOR INSERT TO authenticated
  WITH CHECK (public.get_my_role() IN ('admin', 'oficina'));

CREATE POLICY "products_update" ON public.products
  FOR UPDATE TO authenticated
  USING (public.get_my_role() IN ('admin', 'oficina'))
  WITH CHECK (public.get_my_role() IN ('admin', 'oficina'));

CREATE POLICY "products_delete" ON public.products
  FOR DELETE TO authenticated
  USING (public.get_my_role() = 'admin');

-- ============================================================
-- POLICIES: SUPPLIERS
-- ============================================================
CREATE POLICY "suppliers_select" ON public.suppliers
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "suppliers_insert" ON public.suppliers
  FOR INSERT TO authenticated
  WITH CHECK (public.get_my_role() IN ('admin', 'oficina'));

CREATE POLICY "suppliers_update" ON public.suppliers
  FOR UPDATE TO authenticated
  USING (public.get_my_role() IN ('admin', 'oficina'))
  WITH CHECK (public.get_my_role() IN ('admin', 'oficina'));

-- ============================================================
-- POLICIES: PRODUCT_PRICES
-- ============================================================
CREATE POLICY "product_prices_select" ON public.product_prices
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "product_prices_insert" ON public.product_prices
  FOR INSERT TO authenticated
  WITH CHECK (public.get_my_role() IN ('admin', 'oficina'));

-- ============================================================
-- POLICIES: LABOR_RATES
-- ============================================================
CREATE POLICY "labor_rates_select" ON public.labor_rates
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "labor_rates_insert" ON public.labor_rates
  FOR INSERT TO authenticated
  WITH CHECK (public.get_my_role() = 'admin');

CREATE POLICY "labor_rates_update" ON public.labor_rates
  FOR UPDATE TO authenticated
  USING (public.get_my_role() = 'admin')
  WITH CHECK (public.get_my_role() = 'admin');

-- ============================================================
-- POLICIES: WORK_TEMPLATES
-- ============================================================
CREATE POLICY "templates_select" ON public.work_templates
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "templates_insert" ON public.work_templates
  FOR INSERT TO authenticated
  WITH CHECK (public.get_my_role() IN ('admin', 'oficina'));

CREATE POLICY "templates_update" ON public.work_templates
  FOR UPDATE TO authenticated
  USING (public.get_my_role() IN ('admin', 'oficina'))
  WITH CHECK (public.get_my_role() IN ('admin', 'oficina'));

CREATE POLICY "templates_delete" ON public.work_templates
  FOR DELETE TO authenticated
  USING (public.get_my_role() = 'admin');

-- ============================================================
-- POLICIES: TEMPLATE_ITEMS
-- ============================================================
CREATE POLICY "template_items_select" ON public.template_items
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "template_items_insert" ON public.template_items
  FOR INSERT TO authenticated
  WITH CHECK (public.get_my_role() IN ('admin', 'oficina'));

CREATE POLICY "template_items_update" ON public.template_items
  FOR UPDATE TO authenticated
  USING (public.get_my_role() IN ('admin', 'oficina'))
  WITH CHECK (public.get_my_role() IN ('admin', 'oficina'));

-- ============================================================
-- POLICIES: TEMPLATE_LABOR_RULES
-- ============================================================
CREATE POLICY "template_labor_rules_select" ON public.template_labor_rules
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "template_labor_rules_insert" ON public.template_labor_rules
  FOR INSERT TO authenticated
  WITH CHECK (public.get_my_role() IN ('admin', 'oficina'));

-- ============================================================
-- POLICIES: QUOTES
-- ============================================================
CREATE POLICY "quotes_select" ON public.quotes
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "quotes_insert" ON public.quotes
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "quotes_update" ON public.quotes
  FOR UPDATE TO authenticated
  USING (public.get_my_role() IN ('admin', 'oficina') OR user_id = auth.uid())
  WITH CHECK (public.get_my_role() IN ('admin', 'oficina') OR user_id = auth.uid());

CREATE POLICY "quotes_delete" ON public.quotes
  FOR DELETE TO authenticated
  USING (public.get_my_role() = 'admin');

-- ============================================================
-- POLICIES: QUOTE_ITEMS
-- ============================================================
CREATE POLICY "quote_items_select" ON public.quote_items
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "quote_items_insert" ON public.quote_items
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "quote_items_update" ON public.quote_items
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "quote_items_delete" ON public.quote_items
  FOR DELETE TO authenticated USING (true);

-- ============================================================
-- POLICIES: QUOTE_LABOR
-- ============================================================
CREATE POLICY "quote_labor_select" ON public.quote_labor
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "quote_labor_insert" ON public.quote_labor
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "quote_labor_update" ON public.quote_labor
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "quote_labor_delete" ON public.quote_labor
  FOR DELETE TO authenticated USING (true);

-- ============================================================
-- POLICIES: QUOTE_HISTORY (solo lectura, append via app)
-- ============================================================
CREATE POLICY "quote_history_select" ON public.quote_history
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "quote_history_insert" ON public.quote_history
  FOR INSERT TO authenticated WITH CHECK (true);

-- ============================================================
-- SEED DATA
-- ============================================================

-- Labor rates
INSERT INTO public.labor_rates (role_name, rate_per_hour, rate_per_day) VALUES
  ('Oficial', 5000, 40000),
  ('Ayudante', 3000, 24000)
ON CONFLICT (role_name) DO NOTHING;

-- Products
INSERT INTO public.products (name, unit, category, current_price) VALUES
  ('Caño Estructural 40x40x1.6 (6m)', 'barra', 'Caños', 25000),
  ('Hierro Redondo Liso 12mm (6m)', 'barra', 'Hierros', 15000),
  ('Planchuela 1 1/4 x 3/16 (6m)', 'barra', 'Planchuelas', 18000),
  ('Electrodo 6013 2.5mm', 'kg', 'Insumos', 8000),
  ('Disco de Corte 115mm', 'un', 'Insumos', 2500),
  ('Pintura Antióxido Negro', 'lt', 'Pintura', 12000),
  ('Bisagra Munición 100mm', 'un', 'Herrajes', 3500),
  ('Cerradura de Seguridad', 'un', 'Herrajes', 45000);

-- Template: Reja Clásica
WITH inserted_template AS (
  INSERT INTO public.work_templates (name, description, category, inputs_schema, options_schema, settings)
  VALUES (
    'Reja Clásica',
    'Reja de caño estructural y hierro redondo',
    'Rejas',
    '[{"name":"ancho","type":"number","label":"Ancho (m)"},{"name":"alto","type":"number","label":"Alto (m)"},{"name":"separacion","type":"number","label":"Separación barrotes (m)","default":0.12}]'::jsonb,
    '[{"name":"pintura","type":"boolean","label":"Lleva pintura","default":true}]'::jsonb,
    '{"margin":30,"extras":10}'::jsonb
  )
  RETURNING id
),
product_ids AS (
  SELECT id, name FROM public.products
  WHERE name IN (
    'Caño Estructural 40x40x1.6 (6m)',
    'Hierro Redondo Liso 12mm (6m)',
    'Electrodo 6013 2.5mm',
    'Disco de Corte 115mm',
    'Pintura Antióxido Negro'
  )
)
INSERT INTO public.template_items (template_id, product_id, formula, waste_factor, rounding_rule)
SELECT
  t.id,
  p.id,
  CASE p.name
    WHEN 'Caño Estructural 40x40x1.6 (6m)'  THEN '2 * (ancho + alto) / 6'
    WHEN 'Hierro Redondo Liso 12mm (6m)'    THEN '(ancho / separacion) * alto / 6'
    WHEN 'Electrodo 6013 2.5mm'             THEN '(ancho * alto) * 0.2'
    WHEN 'Disco de Corte 115mm'             THEN '(ancho * alto) * 0.5'
    WHEN 'Pintura Antióxido Negro'          THEN '(ancho * alto) * 0.3 * (pintura ? 1 : 0)'
  END,
  CASE p.name
    WHEN 'Caño Estructural 40x40x1.6 (6m)' THEN 1.1
    WHEN 'Hierro Redondo Liso 12mm (6m)'   THEN 1.1
    ELSE 1.0
  END,
  CASE p.name
    WHEN 'Caño Estructural 40x40x1.6 (6m)' THEN 'ceil'
    WHEN 'Hierro Redondo Liso 12mm (6m)'   THEN 'ceil'
    WHEN 'Disco de Corte 115mm'            THEN 'ceil'
    WHEN 'Pintura Antióxido Negro'         THEN 'ceil'
    ELSE 'none'
  END
FROM inserted_template t, product_ids p;

-- Labor rules for Reja Clásica
WITH template_id AS (
  SELECT id FROM public.work_templates WHERE name = 'Reja Clásica' LIMIT 1
)
INSERT INTO public.template_labor_rules (template_id, role_name, formula_hours)
SELECT id, 'Oficial', 'ancho * alto * 2' FROM template_id
UNION ALL
SELECT id, 'Ayudante', 'ancho * alto * 2' FROM template_id;

-- ============================================================
-- USUARIO ADMIN
-- Nota: Crear el usuario con Supabase Auth primero:
--   1. Ir a Authentication → Users → Add User
--   2. Email: dariza@gmail.com | Password: admin123
--   3. El trigger handle_new_user creará el perfil automáticamente
--   4. Luego ejecutar el UPDATE de abajo para asignarle rol admin:
--
UPDATE public.profiles
SET role = 'admin', name = 'Dariza Admin'
WHERE id = (
  SELECT id FROM auth.users WHERE email = 'dariza@gmail.com'
);
-- ============================================================

-- ============================================================
-- MIGRACIÓN: Agregar campos de teléfono, email y CUIT a presupuestos (para clientes libres)
-- Ejecutar en Supabase SQL Editor
-- ============================================================

ALTER TABLE public.quotes
  ADD COLUMN IF NOT EXISTS client_phone_free TEXT,
  ADD COLUMN IF NOT EXISTS client_email_free TEXT,
  ADD COLUMN IF NOT EXISTS client_cuit_free TEXT;

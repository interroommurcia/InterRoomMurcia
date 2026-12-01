-- ============================================================
-- PORTAL DEL PROPIETARIO (/propietario)
-- Requiere antes: migration_facturas.sql, migration_facturas_trimestral.sql,
-- migration_cliente_documentos.sql y migration_cliente_documentos_visibilidad.sql
-- (estas dos últimas están en la raíz del repo).
-- ============================================================

-- 1) Facturas en borrador.
-- Del 5 al 7 de cada mes el cron crea un borrador por cada mensualidad sin
-- facturar. El propietario NO lo ve hasta que el admin lo aprueba: al aprobar
-- se le asigna número correlativo, se genera el PDF y pasa a 'emitida'.
alter table public.facturas add column if not exists estado text not null default 'emitida';
alter table public.facturas drop constraint if exists facturas_estado_check;
alter table public.facturas add constraint facturas_estado_check check (estado in ('borrador', 'emitida'));
-- Un borrador aún no tiene número (no debe consumir correlativo).
alter table public.facturas alter column numero drop not null;
alter table public.facturas add column if not exists emitida_at timestamptz;
alter table public.facturas add column if not exists notificada_at timestamptz;
create index if not exists facturas_estado_idx on public.facturas(estado);

-- 2) Cuentas de acceso: usuario de Supabase Auth (Google, Apple o email
-- verificado) → ficha del cliente propietario. Se crea sola en el primer
-- acceso si el email verificado coincide con clientes.email.
create table if not exists public.propietario_cuentas (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  email text not null,
  avisos jsonb not null default '{"factura": true, "liquidacion": true, "habitacion": true, "documento": true}'::jsonb,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);
-- Solo se accede con service role desde el servidor.
alter table public.propietario_cuentas enable row level security;
create index if not exists idx_propietario_cuentas_cliente on public.propietario_cuentas(cliente_id);

-- 3) Documentos del propietario: piso al que pertenecen, vencimiento (seguro)
-- y quién los subió. La categoría es texto libre: 'escritura' no necesita CHECK.
alter table public.cliente_documentos add column if not exists propiedad_id uuid references public.propiedades(id) on delete set null;
alter table public.cliente_documentos add column if not exists vence_el date;
alter table public.cliente_documentos add column if not exists subido_por text not null default 'admin';
create index if not exists idx_cliente_documentos_propiedad on public.cliente_documentos(propiedad_id);

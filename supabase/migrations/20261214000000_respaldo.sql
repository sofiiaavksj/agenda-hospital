-- =====================================================================
-- RESPALDO ANTES DE LA ACTUALIZACIÓN DE DICIEMBRE (ejecutar PRIMERO)
-- ---------------------------------------------------------------------
-- Copia las tablas actuales a un esquema aparte ("respaldo"), que no se
-- expone en la API: nadie puede leerlo desde el navegador.
-- No modifica ni borra nada de las tablas originales.
-- Se puede ejecutar más de una vez: si la copia ya existe, no la repite.
--
-- Retención: el respaldo contiene datos personales (contactos de pacientes).
-- Bórrelo dentro de 30 días, igual que los datos originales, con:
--   drop schema respaldo cascade;
-- =====================================================================
create schema if not exists respaldo;
revoke all on schema respaldo from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema respaldo from anon, authenticated';
  end if;
end $$;

create table if not exists respaldo.recordatorios_20261214 as table public.recordatorios;
create table if not exists respaldo.mensajes_20261214 as table public.mensajes;
create table if not exists respaldo.visitas_20261214 as table public.visitas;
create table if not exists respaldo.consultas_transporte_20261214 as table public.consultas_transporte;

-- Revise que las cantidades coincidan con las tablas originales:
select 'recordatorios' tabla, (select count(*) from public.recordatorios) original, (select count(*) from respaldo.recordatorios_20261214) respaldo
union all select 'mensajes', (select count(*) from public.mensajes), (select count(*) from respaldo.mensajes_20261214)
union all select 'visitas', (select count(*) from public.visitas), (select count(*) from respaldo.visitas_20261214)
union all select 'consultas_transporte', (select count(*) from public.consultas_transporte), (select count(*) from respaldo.consultas_transporte_20261214);

-- =====================================================================
-- ACTUALIZACIÓN DE DICIEMBRE: panel para directores, contactos e historial
-- Ejecutar DESPUÉS de 20261214000000_respaldo.sql, en Supabase → SQL Editor.
-- Sólo agrega tablas y columnas: no borra ni modifica datos existentes.
-- Se puede ejecutar más de una vez sin problema.
-- =====================================================================

-- 1. Aviso 4 días antes (para alcanzar a avisar con 72 horas)
alter type tipo_mensaje add value if not exists 'cuatro_dias';

-- 2. Sesión anónima y canal de acceso del recordatorio (SMS, QR u otro)
alter table recordatorios add column if not exists sesion text;
alter table recordatorios add column if not exists canal_acceso text;
alter table recordatorios drop constraint if exists recordatorios_sesion_check;
alter table recordatorios add constraint recordatorios_sesion_check check (char_length(sesion) <= 40);
alter table recordatorios drop constraint if exists recordatorios_canal_acceso_check;
alter table recordatorios add constraint recordatorios_canal_acceso_check
  check (canal_acceso in ('sms', 'qr', 'sitio-hospital', 'otro'));

-- 3. Eventos anónimos: ingresos, inicio del formulario, clics de llamada y
--    opciones de transporte. Nunca guardan nombre, contacto ni dirección.
create table if not exists eventos (
  id bigint generated always as identity primary key,
  creado_en timestamptz not null default now(),
  tipo text not null check (tipo in ('ingreso', 'formulario_inicio', 'contacto', 'transporte_opcion')),
  sesion text check (char_length(sesion) <= 40),
  canal text check (canal in ('sms', 'qr', 'sitio-hospital', 'otro')),
  servicio text check (char_length(servicio) <= 80),
  numero text check (char_length(numero) <= 20),
  necesidad text check (necesidad in ('cancelar', 'cambiar', 'consultar')),
  pagina text check (char_length(pagina) <= 40),
  detalle text check (char_length(detalle) <= 40)
);
create index if not exists eventos_tipo_creado on eventos (tipo, creado_en);
create index if not exists eventos_creado on eventos (creado_en);

-- 4. Teléfonos administrables desde el panel
create table if not exists contactos (
  id uuid primary key default gen_random_uuid(),
  servicio text not null check (char_length(servicio) between 2 and 80),
  numero text not null check (numero ~ '^[0-9]{3,12}$'),
  numero2 text check (numero2 ~ '^[0-9]{3,12}$'),
  horario text check (char_length(horario) <= 140),
  descripcion text check (char_length(descripcion) <= 220),
  categoria text not null default 'administrativo' check (categoria in ('administrativo', 'orientacion', 'emergencia')),
  necesidades text[] not null default '{}',
  activo boolean not null default true,
  orden int not null default 0,
  actualizado_en timestamptz not null default now()
);
-- Contactos iniciales (sólo si la tabla está vacía)
insert into contactos (orden, servicio, numero, numero2, horario, descripcion, categoria, necesidades)
select * from (values
  (1, 'Agendamiento de consultas nuevas', '512336855', null, null,
      'Si es su primera hora con una especialidad: para cancelar, cambiar o consultar por esa hora.', 'administrativo', '{cancelar,cambiar,consultar}'::text[]),
  (2, 'Agendamiento de controles (consultas repetidas)', '512336336', null, null,
      'Si ya se atiende en esa especialidad: para cancelar, cambiar o consultar por esa hora.', 'administrativo', '{cancelar,cambiar,consultar}'::text[]),
  (3, 'Consultas de atención ambulatoria (OIRS)', '512336288', '512687038', 'Lunes a viernes, 08:00 a 16:00',
      'Dudas sobre policlínicos, exámenes y atención ambulatoria.', 'administrativo', '{consultar}'::text[]),
  (4, 'Consultas de áreas de hospitalización (OIRS)', '512336702', '512336703',
      'Lunes a viernes 08:00 a 18:00; sábados, domingos y festivos 09:00 a 18:00',
      'Información sobre pacientes hospitalizados.', 'administrativo', '{consultar}'::text[]),
  (5, 'Banco de Sangre: agendar donación', '512336169', null, '09:00 a 13:30',
      'Para donar sangre. Ingreso por Avenida Videla.', 'administrativo', '{}'::text[]),
  (6, 'Salud Responde (Ministerio de Salud)', '6003607777', null, 'Todos los días, las 24 horas',
      'Orientación de salud con profesionales, en todo el país.', 'orientacion', '{}'::text[]),
  (7, 'Ambulancia (SAMU)', '131', null, 'Las 24 horas', 'Emergencias médicas.', 'emergencia', '{}'::text[])
) v(orden, servicio, numero, numero2, horario, descripcion, categoria, necesidades)
where not exists (select 1 from contactos);

-- 5. Historial estadístico: sólo conteos agregados por día, sin datos personales.
--    Clave (fecha, métrica, dimensión): volver a consolidar un día reemplaza
--    sus valores, nunca los duplica.
create table if not exists estadisticas_diarias (
  fecha date not null,
  metrica text not null check (char_length(metrica) <= 40),
  dimension text not null default '' check (char_length(dimension) <= 160),
  valor int not null check (valor >= 0),
  actualizado_en timestamptz not null default now(),
  primary key (fecha, metrica, dimension)
);
-- Días cuyas estadísticas quedaron consolidadas mientras sus registros estaban completos.
create table if not exists consolidacion_dias (
  fecha date primary key,
  actualizado_en timestamptz not null default now()
);
-- Bitácora de cada consolidación (para revisar su funcionamiento en el panel).
create table if not exists consolidaciones (
  id bigint generated always as identity primary key,
  ejecutado_en timestamptz not null default now(),
  desde date,
  hasta date,
  filas int,
  borrados int,
  ok boolean not null,
  detalle text check (char_length(detalle) <= 500)
);

-- 6. Seguridad: igual que el resto, sin acceso desde el navegador.
alter table eventos enable row level security;
alter table contactos enable row level security;
alter table estadisticas_diarias enable row level security;
alter table consolidacion_dias enable row level security;
alter table consolidaciones enable row level security;
revoke all on eventos, contactos, estadisticas_diarias, consolidacion_dias, consolidaciones from anon, authenticated;

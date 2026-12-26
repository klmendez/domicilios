-- DOMI: tablas. Importes en pesos enteros. Nadie lee ni escribe aquí directamente:
-- la aplicación solo puede llamar a las funciones públicas de 20261226000004_acceso.sql.
create schema privado;
revoke all on schema privado from public;

create table public.configuracion (
  unica boolean primary key default true check (unica),
  limite_por_movil int not null check (limite_por_movil between 1 and 20),
  vigencia_cotizacion_min int not null check (vigencia_cotizacion_min > 0),
  vigencia_enlace_horas int not null check (vigencia_enlace_horas > 0),
  abre text not null,
  cierra text not null
);
create table public.consecutivos (nombre text primary key, valor int not null);

create table public.zonas (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  nombre text not null,
  lat float8 not null,
  lng float8 not null,
  radio_km float8 not null check (radio_km > 0 and radio_km <= 50),
  tarifa bigint not null check (tarifa >= 0),
  activa boolean not null
);

-- Comparte id con la cuenta de acceso (auth.users).
create table public.usuarios (
  id uuid primary key references auth.users (id),
  n bigint generated always as identity,
  usuario text not null unique check (usuario ~ '^[a-z0-9][a-z0-9._-]{2,29}$'),
  nombre text not null,
  correo text not null unique,
  telefono text not null,
  rol text not null check (rol in ('central', 'movil', 'emprendimiento')),
  subrol text check (subrol in ('administracion', 'despacho', 'caja')),
  estado text not null check (estado in ('pendiente', 'aprobada', 'rechazada', 'suspendida')),
  motivo_estado text,
  creado timestamptz not null,
  check ((rol = 'central') = (subrol is not null))
);
create table public.moviles (
  id uuid primary key references public.usuarios (id),
  codigo text not null unique,
  identificacion text not null,
  placa text not null,
  disponible boolean not null default false
);
create table public.documentos (
  movil_id uuid not null references public.moviles (id),
  tipo text not null check (tipo in ('licencia', 'soat')),
  numero text not null,
  vence timestamptz not null,
  estado text not null check (estado in ('en_revision', 'aprobado', 'rechazado')),
  primary key (movil_id, tipo)
);
-- Solo la última posición: no se guarda el recorrido de nadie.
create table public.ubicaciones (
  movil_id uuid primary key references public.moviles (id),
  lat float8 not null check (abs(lat) <= 90),
  lng float8 not null check (abs(lng) <= 180),
  precision_m int not null,
  capturada timestamptz not null,
  recibida timestamptz not null,
  rumbo float8,
  simulada boolean not null
);
create table public.emprendimientos (
  id uuid primary key references public.usuarios (id),
  nombre text not null,
  direccion text not null,
  lat float8 not null,
  lng float8 not null
);
create table public.direcciones (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  emprendimiento_id uuid not null references public.emprendimientos (id),
  etiqueta text not null,
  direccion text not null,
  lat float8 not null,
  lng float8 not null
);
create table public.acuerdos (
  emprendimiento_id uuid primary key references public.emprendimientos (id),
  mensualidad bigint check (mensualidad >= 0),
  comision_pct numeric check (comision_pct between 0 and 100),
  base_comision text check (base_comision in ('producto', 'domicilio')),
  activo boolean not null,
  vigente_desde timestamptz not null
);

create table public.domicilios (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  codigo text not null unique,
  emprendimiento_id uuid not null references public.emprendimientos (id),
  referencia text not null,
  producto text not null,
  valor_producto bigint not null check (valor_producto >= 0),
  destinatario_nombre text not null,
  destinatario_telefono text not null,
  recogida_direccion text not null,
  recogida_lat float8 not null,
  recogida_lng float8 not null,
  entrega_direccion text not null,
  entrega_lat float8 not null,
  entrega_lng float8 not null,
  zona_id uuid not null references public.zonas (id),
  indicaciones text not null,
  quien_paga text not null check (quien_paga in ('destinatario', 'emprendimiento', 'mixto')),
  estado text not null check (estado in ('solicitado', 'cotizado', 'aceptado', 'asignado', 'recogido', 'entregado',
    'rechazado', 'cancelado', 'novedad', 'devolucion_en_curso', 'devuelto')),
  codigo_entrega text not null,
  devolucion_importe bigint check (devolucion_importe >= 0),
  recepcion_confirmada timestamptz,
  estrellas int check (estrellas between 1 and 5),
  comentario text,
  valorado timestamptz,
  creado timestamptz not null,
  cerrado timestamptz
);
create index on public.domicilios (emprendimiento_id);
create index on public.domicilios (cerrado);
create table public.enlaces (
  domicilio_id uuid primary key references public.domicilios (id),
  token text not null unique,
  vence timestamptz not null,
  revocado boolean not null default false
);
create table public.pruebas (
  domicilio_id uuid not null references public.domicilios (id),
  momento text not null check (momento in ('entrega', 'devolucion')),
  tipo text not null check (tipo in ('foto', 'firma', 'codigo')),
  valor text not null,
  primary key (domicilio_id, momento)
);
create table public.cotizaciones (
  domicilio_id uuid not null references public.domicilios (id),
  version int not null,
  importe bigint not null check (importe > 0),
  creada timestamptz not null,
  vence timestamptz not null,
  autor_id uuid not null references public.usuarios (id),
  acepta boolean,
  respondida_por uuid references public.usuarios (id),
  respondida timestamptz,
  motivo text,
  primary key (domicilio_id, version)
);
create table public.novedades (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  domicilio_id uuid not null references public.domicilios (id),
  motivo text not null check (motivo in ('cliente_ausente', 'direccion_errada', 'cliente_rechaza', 'otro')),
  detalle text not null,
  fecha timestamptz not null,
  estado_previo text not null check (estado_previo in ('asignado', 'recogido')),
  decision text check (decision in ('reintentar', 'devolver', 'cancelar')),
  resuelta timestamptz,
  resuelta_por uuid references public.usuarios (id),
  nota text
);
create index on public.novedades (domicilio_id);
create table public.ofertas (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  domicilio_id uuid not null references public.domicilios (id),
  movil_id uuid not null references public.moviles (id),
  fecha timestamptz not null,
  unique (domicilio_id, movil_id)
);
create table public.asignaciones (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  domicilio_id uuid not null references public.domicilios (id),
  movil_id uuid not null references public.moviles (id),
  fecha timestamptz not null,
  cerrada timestamptz
);
-- Un servicio nunca tiene dos móviles a la vez.
create unique index on public.asignaciones (domicilio_id) where cerrada is null;
create index on public.asignaciones (movil_id);
create index on public.asignaciones (domicilio_id);
create table public.eventos (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  domicilio_id uuid not null references public.domicilios (id),
  titulo text not null,
  detalle text not null,
  actor text not null,
  fecha timestamptz not null,
  capturado timestamptz,
  inconsistencia boolean not null default false
);
create index on public.eventos (domicilio_id);

create table public.cargos (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  domicilio_id uuid references public.domicilios (id),
  emprendimiento_id uuid not null references public.emprendimientos (id),
  concepto text not null check (concepto in ('producto', 'domicilio', 'devolucion', 'cancelacion', 'comision', 'mensualidad')),
  deudor text not null check (deudor in ('destinatario', 'emprendimiento')),
  acreedor text not null check (acreedor in ('emprendimiento', 'central')),
  importe bigint not null check (importe > 0),
  fecha timestamptz not null,
  anulado boolean not null default false,
  periodo text
);
create index on public.cargos (domicilio_id);
create unique index on public.cargos (emprendimiento_id, periodo) where concepto = 'mensualidad';
create table public.pagos (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  domicilio_id uuid not null references public.domicilios (id),
  tipo text not null check (tipo in ('abono', 'recaudo', 'posterior')),
  importe bigint not null check (importe > 0),
  medio text not null check (medio in ('efectivo', 'nequi', 'daviplata', 'transferencia')),
  receptor text not null check (receptor in ('movil', 'central', 'emprendimiento')),
  movil_id uuid references public.moviles (id),
  referencia text not null,
  estado text not null check (estado in ('informado', 'verificado', 'rechazado')),
  registrado_por text not null,
  fecha timestamptz not null,
  check (receptor <> 'movil' or movil_id is not null)
);
create index on public.pagos (domicilio_id);
create table public.aplicaciones (
  pago_id uuid not null references public.pagos (id),
  cargo_id uuid not null references public.cargos (id),
  n bigint generated always as identity,
  importe bigint not null check (importe > 0),
  primary key (pago_id, cargo_id)
);
create index on public.aplicaciones (cargo_id);
create table public.entregas_dinero (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  movil_id uuid not null references public.moviles (id),
  importe bigint not null check (importe > 0),
  medio text not null check (medio in ('efectivo', 'nequi', 'daviplata', 'transferencia')),
  referencia text not null,
  estado text not null check (estado in ('informado', 'verificado', 'rechazado')),
  fecha timestamptz not null
);
create table public.liquidaciones (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  codigo text not null unique,
  contraparte text not null check (contraparte in ('movil', 'emprendimiento')),
  contraparte_id uuid not null references public.usuarios (id),
  desde timestamptz not null,
  hasta timestamptz not null,
  esperado bigint not null,
  pagado bigint not null check (pagado >= 0),
  diferencia bigint not null,
  nota text not null,
  autor_id uuid not null references public.usuarios (id),
  fecha timestamptz not null
);
-- Positivo: la contraparte debe a la central. Negativo: la central le debe.
create table public.movimientos (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  contraparte text not null check (contraparte in ('movil', 'emprendimiento')),
  contraparte_id uuid not null references public.usuarios (id),
  domicilio_id uuid references public.domicilios (id),
  concepto text not null,
  importe bigint not null check (importe <> 0),
  fecha timestamptz not null,
  liquidacion_id uuid references public.liquidaciones (id)
);
create index on public.movimientos (contraparte_id) where liquidacion_id is null;
create index on public.movimientos (liquidacion_id);

create table public.notificaciones (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  para text not null,
  texto text not null,
  domicilio_id uuid references public.domicilios (id),
  fecha timestamptz not null,
  leida boolean not null default false
);
create index on public.notificaciones (para, n desc);
create table public.auditoria (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  fecha timestamptz not null,
  actor text not null,
  accion text not null,
  detalle text not null
);
-- Resultado de cada comando: repetirlo no duplica sus efectos.
create table public.procesados (
  id text primary key,
  actor uuid,
  resultado text,
  fecha timestamptz not null
);

-- Sin políticas, RLS niega todo acceso directo. Además se retiran los permisos de tabla.
do $$
declare t text;
begin
  for t in select tablename from pg_catalog.pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Valores iniciales de ejemplo: la empresa debe confirmarlos en Configuración.
insert into public.configuracion values (true, 3, 30, 48, '07:00', '21:00');
insert into public.consecutivos values ('domicilio', 100), ('liquidacion', 0), ('movil', 0);
insert into public.zonas (nombre, lat, lng, radio_km, tarifa, activa) values
  ('Centro', 2.4419, -76.6063, 1.6, 6000, true),
  ('Norte', 2.4745, -76.5832, 3.2, 9000, true),
  ('Sur', 2.4285, -76.6165, 1.8, 7000, true),
  ('Occidente', 2.4452, -76.6292, 1.8, 8000, true);

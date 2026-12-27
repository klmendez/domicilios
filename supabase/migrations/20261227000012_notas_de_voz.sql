-- Notas de voz de los móviles para la central. El audio se guarda aquí, no en un archivo con
-- dirección pública: solo lo entrega `ver_nota`, a quien puede oírlo, y se borra a los 30 días.
create table public.notas_voz (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  movil_id uuid not null references public.moviles (id),
  domicilio_id uuid references public.domicilios (id),
  segundos int not null check (segundos between 1 and 60),
  audio text not null,
  fecha timestamptz not null,
  oida timestamptz
);
create index on public.notas_voz (fecha);
create index on public.notas_voz (movil_id, n desc);
alter table public.notas_voz enable row level security;
revoke all on public.notas_voz from anon, authenticated;

create function privado.c_enviar_nota(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.actor(); d public.domicilios; v_audio text := x ->> 'audio'; v uuid;
begin
  perform privado.exigir(u.rol = 'movil', 'Tu perfil no tiene permiso para esta acción.');
  if x ->> 'domicilioId' is not null then d := privado.domicilio_asignado((x ->> 'domicilioId')::uuid); end if;
  perform privado.exigir((x ->> 'segundos') ~ '^[0-9]{1,2}$' and (x ->> 'segundos')::int between 1 and 60, 'La nota debe durar entre 1 segundo y 1 minuto.');
  perform privado.exigir(length(v_audio) <= 1500000 and v_audio ~ '^data:audio/(webm|mp4|ogg|wav);base64,[A-Za-z0-9+/]+=*$', 'No se pudo leer la nota de voz. Grábala de nuevo.');
  perform privado.exigir((select count(*) from public.notas_voz where movil_id = u.id and fecha > privado.ahora() - interval '1 hour') < 30, 'Enviaste muchas notas seguidas. Espera un momento o llama a la central.');
  delete from public.notas_voz where fecha < privado.ahora() - interval '30 days';
  insert into public.notas_voz (movil_id, domicilio_id, segundos, audio, fecha) values (u.id, d.id, (x ->> 'segundos')::int, v_audio, privado.ahora()) returning id into v;
  perform privado.avisar('central', 'Nota de voz de ' || privado.nombre_movil(u.id) || coalesce(' · ' || d.codigo, ''), d.id);
  return v;
end $$;
create function privado.c_oir_nota(x jsonb) returns text language plpgsql set search_path = '' as $$
begin
  perform privado.central('despacho');
  perform privado.exigir(exists (select 1 from public.notas_voz where id = (x ->> 'notaId')::uuid), 'La nota de voz ya no existe.');
  update public.notas_voz set oida = privado.ahora() where id = (x ->> 'notaId')::uuid and oida is null;
  return null;
end $$;

create or replace function privado.despachar(tipo text, x jsonb) returns text language plpgsql set search_path = '' as $$
begin
  case tipo
    when 'preferenciaCotizacion' then return privado.c_preferencia_cotizacion(x);
    when 'cambiarEstadoCuenta' then return privado.c_cambiar_estado_cuenta(x);
    when 'cambiarSubrol' then return privado.c_cambiar_subrol(x);
    when 'actualizarDocumento' then return privado.c_actualizar_documento(x);
    when 'revisarDocumento' then return privado.c_revisar_documento(x);
    when 'cambiarDisponibilidad' then return privado.c_cambiar_disponibilidad(x);
    when 'enviarUbicacion' then return privado.c_enviar_ubicacion(x);
    when 'guardarDireccion' then return privado.c_guardar_direccion(x);
    when 'borrarDireccion' then return privado.c_borrar_direccion(x);
    when 'crearDomicilio' then return privado.c_crear_domicilio(x);
    when 'cotizar' then return privado.c_cotizar(x);
    when 'responderCotizacion' then return privado.c_responder_cotizacion(x);
    when 'ofertar' then return privado.c_ofertar(x);
    when 'retirarOferta' then return privado.c_retirar_oferta(x);
    when 'asignar' then return privado.c_asignar(x);
    when 'recoger' then return privado.c_recoger(x);
    when 'entregar' then return privado.c_entregar(x);
    when 'reportarNovedad' then return privado.c_reportar_novedad(x);
    when 'resolverNovedad' then return privado.c_resolver_novedad(x);
    when 'confirmarDevolucion' then return privado.c_confirmar_devolucion(x);
    when 'cancelar' then return privado.c_cancelar(x);
    when 'revocarEnlace' then return privado.c_enlace(x, false);
    when 'renovarEnlace' then return privado.c_enlace(x, true);
    when 'confirmarRecepcion' then return privado.c_confirmar_recepcion(x);
    when 'calificar' then return privado.c_calificar(x);
    when 'registrarPago' then return privado.c_registrar_pago(x);
    when 'revisarPago' then return privado.c_revisar_pago(x);
    when 'informarEntregaDinero' then return privado.c_informar_entrega_dinero(x);
    when 'revisarEntregaDinero' then return privado.c_revisar_entrega_dinero(x);
    when 'registrarAjuste' then return privado.c_registrar_ajuste(x);
    when 'liquidar' then return privado.c_liquidar(x);
    when 'guardarAcuerdo' then return privado.c_guardar_acuerdo(x);
    when 'cobrarMensualidad' then return privado.c_cobrar_mensualidad(x);
    when 'guardarZona' then return privado.c_guardar_zona(x);
    when 'guardarConfiguracion' then return privado.c_guardar_configuracion(x);
    when 'enviarNota' then return privado.c_enviar_nota(x);
    when 'oirNota' then return privado.c_oir_nota(x);
    when 'marcarLeidas' then return privado.c_marcar_leidas();
    else perform privado.exigir(false, 'La acción no existe.');
  end case;
  return null;
end $$;

-- La lista va con el resto de la lectura; el audio, no: se pide al tocar «oír».
create function privado.notas() returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', x.id, 'movilId', x.movil_id, 'domicilioId', x.domicilio_id, 'segundos', x.segundos, 'fecha', privado.ms(x.fecha), 'oida', privado.ms(x.oida))) order by x.n), '[]')
  from (select v.id, v.n, v.movil_id, v.domicilio_id, v.segundos, v.fecha, v.oida from public.notas_voz v join public.usuarios u on u.id = auth.uid() and u.estado = 'aprobada'
    where (v.movil_id = u.id or privado.permiso(u, 'despacho')) and v.fecha > privado.ahora() - interval '30 days' order by v.n desc limit 200) x
$$;
create or replace function public.leer() returns jsonb language sql stable security definer set search_path = '' as $$ select privado.leer() || jsonb_build_object('notas', privado.notas()) $$;
create function public.ver_nota(nota uuid) returns text language plpgsql stable security definer set search_path = '' as $$
declare u public.usuarios := privado.actor();
begin
  return (select audio from public.notas_voz where id = nota and (movil_id = u.id or privado.permiso(u, 'despacho')));
end $$;
revoke all on function public.ver_nota(uuid) from public, anon;
grant execute on function public.ver_nota(uuid) to authenticated;

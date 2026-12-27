-- Autorización del solicitante, limitada a la primera cotización del envío.
alter table public.domicilios add column aceptar_primera_cotizacion boolean not null default false;

create or replace function privado.c_crear_domicilio(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.actor(); e uuid := (x ->> 'emprendimientoId')::uuid; v_valor bigint; v_zona uuid; num int; d public.domicilios;
  v_tipo text := coalesce(x ->> 'tipo', 'envio'); v_otras jsonb := coalesce(nullif(x -> 'otras', 'null'), '[]'); v_envio uuid; r jsonb := x -> 'recogida'; y jsonb; lista uuid[] := '{}';
begin
  perform privado.exigir(case when u.rol = 'emprendimiento' then e = u.id else privado.permiso(u, 'despacho') end, 'Tu perfil no tiene permiso para esta acción.');
  if coalesce((x ->> 'aceptarPrimeraCotizacion')::boolean, false) then
    perform privado.exigir(u.id = e, 'Solo quien solicita puede autorizar el precio.');
  end if;
  perform privado.existe_contraparte('emprendimiento', e);
  perform privado.exigir((select estado = 'aprobada' from public.usuarios where id = e), 'El emprendimiento no está aprobado.');
  if privado.es_invitado(e) then
    perform privado.exigir((select count(distinct coalesce(envio_id, id)) < 3 from public.domicilios where emprendimiento_id = e and estado not in ('entregado', 'cancelado', 'devuelto')),
      'Tienes 3 pedidos en curso. Espera a que termine uno para pedir otro.');
  end if;
  if v_tipo <> 'envio' then
    perform privado.exigir(v_tipo in ('compra', 'vuelta'), 'Ese tipo de servicio no existe.');
    perform privado.exigir(privado.es_invitado(e), 'Ese tipo de servicio es solo para invitados.');
    perform privado.exigir(jsonb_array_length(v_otras) = 0, 'Una compra o una vuelta lleva una sola entrega.');
    if v_tipo = 'compra' then
      perform privado.importe(x -> 'valorProducto', 'El máximo para la compra', 1);
      perform privado.exigir(x ->> 'quienPaga' = 'destinatario' and nullif(x -> 'abono', 'null') is null, 'La compra la paga quien la recibe.');
    else perform privado.exigir((x ->> 'valorProducto')::numeric = 0, 'Una vuelta no lleva cobro de producto.'); end if;
  end if;
  perform privado.exigir(jsonb_array_length(v_otras) < 5, 'Un envío admite hasta 5 entregas.');
  if jsonb_array_length(v_otras) > 0 then v_envio := gen_random_uuid(); end if;
  for y in select z.v from (select x as v, 0::bigint as i union all select t.v, t.i from jsonb_array_elements(v_otras) with ordinality t(v, i)) z order by z.i loop
    perform privado.texto(y ->> 'producto', 'El producto');
    perform privado.texto(y #>> '{destinatario,nombre}', 'El nombre del destinatario');
    perform privado.exigir(length(regexp_replace(coalesce(y #>> '{destinatario,telefono}', ''), '\D', '', 'g')) >= 7 and length(y #>> '{destinatario,telefono}') <= 30, 'Escribe un teléfono válido del destinatario.');
    perform privado.texto(r #>> '{direccion}', 'La dirección de recogida');
    perform privado.texto(y #>> '{entrega,direccion}', 'La dirección de entrega');
    perform privado.exigir(length(coalesce(y ->> 'referencia', '')) <= 500 and length(coalesce(y ->> 'indicaciones', '')) <= 1000, 'El texto es demasiado largo.');
    v_valor := privado.importe(y -> 'valorProducto', 'El valor del producto');
    perform privado.exigir(privado.zona_de((r #>> '{lat}')::float8, (r #>> '{lng}')::float8) is not null, 'El punto de recogida está fuera de la zona de cobertura.');
    v_zona := privado.zona_de((y #>> '{entrega,lat}')::float8, (y #>> '{entrega,lng}')::float8);
    perform privado.exigir(v_zona is not null, 'El punto de entrega está fuera de la zona de cobertura.');
    update public.consecutivos set valor = valor + 1 where nombre = 'domicilio' returning valor into num;
    insert into public.domicilios (codigo, emprendimiento_id, referencia, producto, valor_producto, destinatario_nombre, destinatario_telefono,
        recogida_direccion, recogida_lat, recogida_lng, entrega_direccion, entrega_lat, entrega_lng, zona_id, indicaciones, quien_paga, envio_id, tipo, aceptar_primera_cotizacion, estado, codigo_entrega, creado)
      values ('DOM-' || num, e, coalesce(y ->> 'referencia', ''), y ->> 'producto', v_valor, y #>> '{destinatario,nombre}', y #>> '{destinatario,telefono}',
        r #>> '{direccion}', (r #>> '{lat}')::float8, (r #>> '{lng}')::float8,
        y #>> '{entrega,direccion}', (y #>> '{entrega,lat}')::float8, (y #>> '{entrega,lng}')::float8, v_zona, coalesce(y ->> 'indicaciones', ''), y ->> 'quienPaga', v_envio, v_tipo, coalesce((x ->> 'aceptarPrimeraCotizacion')::boolean, false), 'solicitado',
        lpad((('x' || substr(md5(gen_random_uuid()::text), 1, 7))::bit(28)::int % 10000)::text, 4, '0'), privado.ahora())
      returning * into d;
    -- El valor de una compra solo se conoce al hacerla.
    if v_valor > 0 and v_tipo <> 'compra' then perform privado.cargo(d.id, e, 'producto', 'destinatario', 'emprendimiento', v_valor); end if;
    lista := lista || d.id;
    perform privado.evento(d.id, 'Solicitado', d.producto || ' para ' || d.destinatario_nombre);
    if coalesce((y #>> '{abono,importe}')::numeric, 0) > 0 then
      perform privado.c_registrar_pago((y -> 'abono') || jsonb_build_object('domicilioId', d.id, 'receptor', 'emprendimiento'));
    end if;
  end loop;
  perform privado.avisar('central', 'Nueva solicitud ' || privado.rotulo(lista) || '.', lista[1]);
  return lista[1]::text;
end $$;

create function privado.c_preferencia_cotizacion(x jsonb) returns text language plpgsql set search_path = '' as $$
declare lista uuid[] := privado.juntas(privado.domicilio_propio((x ->> 'domicilioId')::uuid));
begin
  perform privado.exigir((select bool_and(estado = 'solicitado') from public.domicilios where id = any(lista)), 'La central ya envió un precio. Revisa la cotización.');
  update public.domicilios set aceptar_primera_cotizacion = (x ->> 'activar')::boolean where id = any(lista);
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
    when 'marcarLeidas' then return privado.c_marcar_leidas();
    else perform privado.exigir(false, 'La acción no existe.');
  end case;
  return null;
end $$;

create or replace function privado.responder_precio(x jsonb, d public.domicilios, automatica boolean) returns text language plpgsql set search_path = '' as $$
declare c public.cotizaciones; acepta_ boolean := coalesce((x ->> 'acepta')::boolean, false); parte bigint; m record; r record; lista uuid[];
  v_motivo text := left(x ->> 'motivo', 500);
  respuestas jsonb := jsonb_build_array(jsonb_build_object('domicilioId', x -> 'domicilioId', 'version', x -> 'version', 'parteEmprendimiento', x -> 'parteEmprendimiento')) || coalesce(nullif(x -> 'otras', 'null'), '[]');
begin
  perform privado.exigir(d.estado = 'cotizado', 'El domicilio ' || d.codigo || ' no tiene una cotización por responder.');
  lista := privado.exigir_todas(d, (select array_agg((t.v ->> 'domicilioId')::uuid) from jsonb_array_elements(respuestas) t(v)), 'Responde');
  for r in select q.id, t.v from public.domicilios q join jsonb_array_elements(respuestas) t(v) on (t.v ->> 'domicilioId')::uuid = q.id order by q.n loop
    d := privado.domicilio(r.id);
    select * into c from public.cotizaciones where domicilio_id = d.id order by version desc limit 1;
    perform privado.exigir(c.version = (r.v ->> 'version')::int, 'La cotización cambió. Revisa el nuevo valor.');
    update public.cotizaciones set acepta = acepta_, respondida_por = d.emprendimiento_id, respondida = privado.ahora(), motivo = v_motivo where domicilio_id = d.id and version = c.version;
    if not acepta_ then
      perform privado.pasar(d.id, array['cotizado'], 'rechazado');
      perform privado.evento(d.id, 'Cotización rechazada', v_motivo);
      continue;
    end if;
    perform privado.exigir(c.vence >= privado.ahora(), 'La cotización venció. Pide una nueva a la central.');
    if d.quien_paga = 'emprendimiento' then parte := c.importe;
    elsif d.quien_paga = 'destinatario' then parte := 0;
    else
      perform privado.exigir(r.v ->> 'parteEmprendimiento' is not null, 'Indica cuánto paga cada parte.');
      parte := privado.importe(r.v -> 'parteEmprendimiento', 'La parte del emprendimiento');
    end if;
    perform privado.exigir(parte <= c.importe, 'La parte del emprendimiento no puede superar el valor del domicilio.');
    if c.importe - parte > 0 then perform privado.cargo(d.id, d.emprendimiento_id, 'domicilio', 'destinatario', 'central', c.importe - parte); end if;
    if parte > 0 then perform privado.cargo(d.id, d.emprendimiento_id, 'domicilio', 'emprendimiento', 'central', parte); end if;
    perform privado.pasar(d.id, array['cotizado'], 'aceptado');
    insert into public.enlaces (domicilio_id, token, vence)
      values (d.id, gen_random_uuid()::text, privado.ahora() + (select vigencia_enlace_horas from public.configuracion) * interval '1 hour')
      on conflict (domicilio_id) do update set vence = excluded.vence;
    perform privado.evento(d.id, case when automatica then 'Cotización aceptada automáticamente' else 'Cotización aceptada' end, privado.pesos(c.importe) || ': destinatario ' || privado.pesos(c.importe - parte) || ', emprendimiento ' || privado.pesos(parte));
  end loop;
  if not acepta_ then
    perform privado.avisar('central', privado.rotulo(lista) || ': cotización rechazada.', lista[1]);
    return null;
  end if;
  perform privado.avisar('central', privado.rotulo(lista) || ' aceptado: listo para asignar.', lista[1]);
  for m in select v.id from public.moviles v join public.usuarios u on u.id = v.id order by u.n loop
    if privado.impedimento(m.id) is null then perform privado.avisar(m.id::text, 'Nuevo servicio disponible: ' || privado.rotulo(lista) || '.'); end if;
  end loop;
  return null;
end $$;

create or replace function privado.c_responder_cotizacion(x jsonb) returns text language sql set search_path = '' as $$
  select privado.responder_precio(x, privado.domicilio_propio((x ->> 'domicilioId')::uuid), false)
$$;

create or replace function privado.c_cotizar(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.central('despacho'); d public.domicilios; v int; v_total bigint := 0; automatica boolean := true; respuestas jsonb; lista uuid[]; r record;
  importes jsonb := jsonb_build_array(jsonb_build_object('domicilioId', x -> 'domicilioId', 'importe', x -> 'importe')) || coalesce(nullif(x -> 'otras', 'null'), '[]');
begin
  for r in select t.v from jsonb_array_elements(importes) with ordinality t(v, i) order by t.i loop v_total := v_total + privado.importe(r.v -> 'importe', 'La cotización', 1); end loop;
  lista := privado.exigir_todas(privado.domicilio((x ->> 'domicilioId')::uuid), (select array_agg((t.v ->> 'domicilioId')::uuid) from jsonb_array_elements(importes) t(v)), 'Cotiza');
  for r in select q.id, (t.v ->> 'importe')::bigint as importe from public.domicilios q join jsonb_array_elements(importes) t(v) on (t.v ->> 'domicilioId')::uuid = q.id order by q.n loop
    d := privado.domicilio(r.id);
    -- RO03: cambiar el precio tras la aceptación exige una nueva autorización.
    if d.estado = 'aceptado' then update public.cargos set anulado = true where domicilio_id = d.id and concepto = 'domicilio'; end if;
    perform privado.pasar(d.id, array['solicitado', 'cotizado', 'rechazado', 'aceptado'], 'cotizado');
    select count(*) + 1 into v from public.cotizaciones where domicilio_id = d.id;
    automatica := automatica and d.aceptar_primera_cotizacion and v = 1;
    insert into public.cotizaciones (domicilio_id, version, importe, creada, autor_id, vence)
      values (d.id, v, r.importe, privado.ahora(), u.id, privado.ahora() + (select vigencia_cotizacion_min from public.configuracion) * interval '1 minute');
    perform privado.evento(d.id, 'Cotizado', privado.pesos(r.importe) || ' · versión ' || v);
    perform privado.auditar('Precio', d.codigo || ': cotización v' || v || ' por ' || privado.pesos(r.importe));
  end loop;
  perform privado.soltar_ofertas(lista, 'ya no está disponible.');
  if automatica then
    select jsonb_agg(jsonb_build_object('domicilioId', c.domicilio_id, 'version', 1, 'parteEmprendimiento', c.importe / 2) order by q.n)
      into respuestas from public.cotizaciones c join public.domicilios q on q.id = c.domicilio_id where q.id = any(lista) and c.version = 1;
    perform privado.responder_precio((respuestas -> 0) || jsonb_build_object('acepta', true, 'otras', respuestas - 0), privado.domicilio(lista[1]), true);
    perform privado.avisar(d.emprendimiento_id::text, privado.rotulo(lista) || ': cotización de ' || privado.pesos(v_total) || ' aceptada automáticamente.', lista[1]);
    return null;
  end if;
  perform privado.avisar(d.emprendimiento_id::text, privado.rotulo(lista) || ' cotizado en ' || privado.pesos(v_total) || '. Acéptalo o recházalo.', lista[1]);
  return null;
end $$;

create or replace function privado.j_domicilio(d public.domicilios, para text) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('id', d.id, 'codigo', d.codigo, 'envioId', d.envio_id, 'aceptarPrimeraCotizacion', nullif(d.aceptar_primera_cotizacion, false), 'tipo', nullif(d.tipo, 'envio'), 'emprendimientoId', d.emprendimiento_id, 'referencia', d.referencia, 'producto', d.producto,
    'valorProducto', d.valor_producto, 'destinatario', jsonb_build_object('nombre', d.destinatario_nombre, 'telefono', d.destinatario_telefono),
    'recogida', jsonb_build_object('direccion', d.recogida_direccion, 'lat', d.recogida_lat, 'lng', d.recogida_lng),
    'entrega', jsonb_build_object('direccion', d.entrega_direccion, 'lat', d.entrega_lat, 'lng', d.entrega_lng),
    'zonaId', d.zona_id, 'indicaciones', d.indicaciones, 'quienPaga', d.quien_paga, 'estado', d.estado, 'codigoEntrega', '',
    'cotizaciones', (select coalesce(jsonb_agg(jsonb_build_object('version', c.version, 'importe', c.importe, 'creada', privado.ms(c.creada), 'vence', privado.ms(c.vence), 'autorId', c.autor_id,
        'respuesta', case when c.acepta is not null then jsonb_build_object('acepta', c.acepta, 'actorId', c.respondida_por, 'fecha', privado.ms(c.respondida), 'motivo', c.motivo) end) order by c.version), '[]')
      from public.cotizaciones c where c.domicilio_id = d.id),
    'novedades', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'motivo', v.motivo, 'detalle', v.detalle, 'fecha', privado.ms(v.fecha), 'estadoPrevio', v.estado_previo,
        'resolucion', case when v.decision is not null then jsonb_build_object('decision', v.decision, 'fecha', privado.ms(v.resuelta), 'actorId', v.resuelta_por, 'nota', v.nota) end) order by v.n), '[]')
      from public.novedades v where v.domicilio_id = d.id),
    -- La imagen se pide aparte con ver_prueba, para no enviarla en cada actualización.
    'prueba', (select jsonb_build_object('tipo', p.tipo, 'valor', '') from public.pruebas p where p.domicilio_id = d.id and p.momento = 'entrega' and para <> 'movil'),
    'devolucion', case when d.devolucion_importe is not null then jsonb_build_object('importe', d.devolucion_importe,
      'prueba', (select jsonb_build_object('tipo', p.tipo, 'valor', '') from public.pruebas p where p.domicilio_id = d.id and p.momento = 'devolucion' and para <> 'movil')) end,
    'seguimiento', (select jsonb_build_object('token', e.token, 'vence', privado.ms(e.vence), 'revocado', e.revocado) from public.enlaces e where e.domicilio_id = d.id and para <> 'movil'),
    'recepcionConfirmada', privado.ms(d.recepcion_confirmada),
    'valoracion', case when d.estrellas is not null then jsonb_build_object('estrellas', d.estrellas, 'comentario', d.comentario, 'fecha', privado.ms(d.valorado)) end,
    'creado', privado.ms(d.creado), 'cerrado', privado.ms(d.cerrado)))
$$;

revoke execute on all functions in schema privado from public;

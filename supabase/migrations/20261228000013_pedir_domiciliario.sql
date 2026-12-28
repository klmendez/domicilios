-- Un negocio registrado pide un domiciliario sin decir a dónde va. Se ofrece enseguida a los móviles, la central
-- asigna y el móvil anota la entrega. El precio es la tarifa de la zona, que el negocio acepta al pedir.
alter table public.domicilios add column destino text check (destino in ('pendiente', 'registrado'));

create function privado.c_pedir_movil(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('emprendimiento'); r jsonb := x -> 'recogida'; v_zona uuid; num int; d public.domicilios; m record;
  v_producto text := coalesce(nullif(privado.limpio(x ->> 'producto'), ''), 'Paquete');
begin
  perform privado.exigir(not u.invitado, 'Solo un negocio registrado puede pedir un domiciliario sin decir a dónde va.');
  perform privado.texto(r ->> 'direccion', 'La dirección de recogida');
  perform privado.exigir(x ->> 'quienPaga' in ('destinatario', 'emprendimiento'), 'Indica quién paga el domicilio.');
  perform privado.texto(v_producto, 'El producto');
  v_zona := privado.zona_de((r ->> 'lat')::float8, (r ->> 'lng')::float8);
  perform privado.exigir(v_zona is not null, 'El punto de recogida está fuera de la zona de cobertura.');
  update public.consecutivos set valor = valor + 1 where nombre = 'domicilio' returning valor into num;
  insert into public.domicilios (codigo, emprendimiento_id, referencia, producto, valor_producto, destinatario_nombre, destinatario_telefono,
      recogida_direccion, recogida_lat, recogida_lng, entrega_direccion, entrega_lat, entrega_lng, zona_id, indicaciones, quien_paga, destino, estado, codigo_entrega, creado)
    values ('DOM-' || num, u.id, '', v_producto, 0, 'Destino por definir', '',
      r ->> 'direccion', (r ->> 'lat')::float8, (r ->> 'lng')::float8, 'La anota el domiciliario al recoger', (r ->> 'lat')::float8, (r ->> 'lng')::float8, v_zona, '', x ->> 'quienPaga', 'pendiente', 'aceptado',
      lpad((('x' || substr(md5(gen_random_uuid()::text), 1, 7))::bit(28)::int % 10000)::text, 4, '0'), privado.ahora())
    returning * into d;
  perform privado.evento(d.id, 'Solicitado', v_producto || ', con destino por definir');
  perform privado.avisar('central', d.codigo || ': ' || (select nombre from public.emprendimientos where id = u.id) || ' necesita un domiciliario. Listo para asignar.', d.id);
  for m in select v.id from public.moviles v join public.usuarios y on y.id = v.id order by y.n loop
    if privado.impedimento(m.id) is null then perform privado.avisar(m.id::text, 'Nuevo servicio disponible: ' || d.codigo || '.'); end if;
  end loop;
  return d.id::text;
end $$;

create function privado.c_completar_entrega(x jsonb) returns text language plpgsql set search_path = '' as $$
declare d public.domicilios := privado.domicilio_asignado((x ->> 'domicilioId')::uuid); e jsonb := x -> 'entrega'; z public.zonas; v_valor bigint; v int; corrige boolean;
  v_nombre text := x #>> '{destinatario,nombre}'; v_telefono text := x #>> '{destinatario,telefono}';
begin
  perform privado.exigir(d.destino is not null, 'La entrega de ' || d.codigo || ' la indicó quien lo pidió.');
  perform privado.exigir(d.estado = 'asignado', 'El domicilio ' || d.codigo || ' cambió de estado. Revisa la información actualizada.');
  perform privado.exigir(not exists (select 1 from public.pagos where domicilio_id = d.id and estado <> 'rechazado'), d.codigo || ' ya tiene un pago registrado. Llama a la central para corregirlo.');
  perform privado.texto(v_nombre, 'El nombre del destinatario');
  perform privado.exigir(length(regexp_replace(coalesce(v_telefono, ''), '\D', '', 'g')) >= 7 and length(v_telefono) <= 30, 'Escribe un teléfono válido del destinatario.');
  perform privado.texto(e ->> 'direccion', 'La dirección de entrega');
  perform privado.exigir(length(coalesce(x ->> 'indicaciones', '')) <= 1000, 'El texto es demasiado largo.');
  v_valor := privado.importe(x -> 'valorProducto', 'El valor del producto');
  select * into z from public.zonas where id = privado.zona_de((e ->> 'lat')::float8, (e ->> 'lng')::float8);
  perform privado.exigir(z.id is not null, 'El punto de entrega está fuera de la zona de cobertura.');
  perform privado.exigir(z.tarifa > 0, 'La zona ' || z.nombre || ' no tiene tarifa. Llama a la central.');
  corrige := d.destino = 'registrado';
  update public.cargos set anulado = true where domicilio_id = d.id;
  update public.domicilios set destino = 'registrado', destinatario_nombre = v_nombre, destinatario_telefono = v_telefono, entrega_direccion = e ->> 'direccion',
    entrega_lat = (e ->> 'lat')::float8, entrega_lng = (e ->> 'lng')::float8, zona_id = z.id, indicaciones = coalesce(x ->> 'indicaciones', ''), valor_producto = v_valor where id = d.id;
  select count(*) + 1 into v from public.cotizaciones where domicilio_id = d.id;
  insert into public.cotizaciones (domicilio_id, version, importe, creada, autor_id, vence, acepta, respondida_por, respondida)
    values (d.id, v, z.tarifa, privado.ahora(), auth.uid(), privado.ahora(), true, d.emprendimiento_id, privado.ahora());
  if v_valor > 0 then perform privado.cargo(d.id, d.emprendimiento_id, 'producto', 'destinatario', 'emprendimiento', v_valor); end if;
  perform privado.cargo(d.id, d.emprendimiento_id, 'domicilio', case when d.quien_paga = 'emprendimiento' then 'emprendimiento' else 'destinatario' end, 'central', z.tarifa);
  insert into public.enlaces (domicilio_id, token, vence)
    values (d.id, gen_random_uuid()::text, privado.ahora() + (select vigencia_enlace_horas from public.configuracion) * interval '1 hour')
    on conflict (domicilio_id) do update set vence = excluded.vence;
  perform privado.evento(d.id, case when corrige then 'Entrega corregida' else 'Entrega anotada' end, (e ->> 'direccion') || ' · domicilio ' || privado.pesos(z.tarifa) || ' · producto ' || privado.pesos(v_valor));
  perform privado.auditar('Precio', d.codigo || ': ' || privado.pesos(z.tarifa) || ' por la zona ' || z.nombre);
  -- Primero el dinero: es lo que el negocio debe comprobar.
  perform privado.avisar(d.emprendimiento_id::text, d.codigo || ': cobramos ' || privado.pesos(v_valor) || ' por el producto. Domicilio ' || privado.pesos(z.tarifa) || '. Va para ' || v_nombre || ', en ' || (e ->> 'direccion') || '.', d.id);
  perform privado.avisar('central', d.codigo || ': entrega ' || case when corrige then 'corregida' else 'anotada' end || ', zona ' || z.nombre || ', ' || privado.pesos(z.tarifa) || '.', d.id);
  return null;
end $$;

-- Lo que sigue es igual que antes, salvo por el destino pendiente.
create or replace function privado.c_cotizar(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.central('despacho'); d public.domicilios; v int; v_total bigint := 0; automatica boolean := true; respuestas jsonb; lista uuid[]; r record;
  importes jsonb := jsonb_build_array(jsonb_build_object('domicilioId', x -> 'domicilioId', 'importe', x -> 'importe')) || coalesce(nullif(x -> 'otras', 'null'), '[]');
begin
  for r in select t.v from jsonb_array_elements(importes) with ordinality t(v, i) order by t.i loop v_total := v_total + privado.importe(r.v -> 'importe', 'La cotización', 1); end loop;
  lista := privado.exigir_todas(privado.domicilio((x ->> 'domicilioId')::uuid), (select array_agg((t.v ->> 'domicilioId')::uuid) from jsonb_array_elements(importes) t(v)), 'Cotiza');
  for r in select q.id, (t.v ->> 'importe')::bigint as importe from public.domicilios q join jsonb_array_elements(importes) t(v) on (t.v ->> 'domicilioId')::uuid = q.id order by q.n loop
    d := privado.domicilio(r.id);
    perform privado.exigir(d.destino is distinct from 'pendiente', d.codigo || ' aún no tiene destino: el precio sale de la zona cuando el móvil lo anote.');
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

create or replace function privado.c_recoger(x jsonb) returns text language plpgsql set search_path = '' as $$
declare una public.domicilios := privado.domicilio_asignado((x ->> 'domicilioId')::uuid); d public.domicilios; lista uuid[]; v_id uuid; total bigint; v bigint; v_compra bigint; v_pago uuid;
  cobro jsonb := nullif(x -> 'cobro', 'null'); efectivo boolean := cobro ->> 'medio' = 'efectivo';
begin
  perform privado.exigir(una.estado = 'asignado', 'El domicilio ' || una.codigo || ' cambió de estado. Revisa la información actualizada.');
  perform privado.exigir(una.destino is distinct from 'pendiente', 'Anota primero a dónde va ' || una.codigo || '.');
  select array_agg(y.id order by y.n), sum(privado.cobro_al_recoger(y)) into lista, total from privado.del_envio(una) y where y.estado = 'asignado';
  if total > 0 then
    perform privado.exigir(cobro is not null, 'Cobra ' || privado.pesos(total) || ' a quien entrega el paquete.');
    if not efectivo then perform privado.texto(cobro ->> 'referencia', 'La referencia de la transferencia'); end if;
  end if;
  -- La compra se registra una sola vez, aunque el servicio cambie de móvil.
  if una.tipo = 'compra' and not exists (select 1 from public.cargos where domicilio_id = una.id and concepto = 'producto' and not anulado) then
    v_compra := privado.importe(coalesce(x -> 'compra', '0'), 'Lo que costó la compra', 1);
    perform privado.exigir(v_compra <= una.valor_producto, 'La compra supera los ' || privado.pesos(una.valor_producto) || ' autorizados. Llama a quien la pidió.');
    update public.domicilios set valor_producto = v_compra where id = una.id;
    perform privado.cargo(una.id, una.emprendimiento_id, 'producto', 'destinatario', 'central', v_compra);
    perform privado.movimiento('movil', auth.uid(), 'Compra pagada ' || una.codigo, -v_compra, una.id);
  end if;
  foreach v_id in array lista loop
    d := privado.domicilio(v_id);
    v := privado.cobro_al_recoger(d);
    if v > 0 then
      insert into public.pagos (domicilio_id, tipo, importe, medio, receptor, movil_id, referencia, estado, registrado_por, fecha)
        values (d.id, 'recogida', v, cobro ->> 'medio', case when efectivo then 'movil' else 'central' end, auth.uid(), privado.limpio(cobro ->> 'referencia'), 'informado', privado.nombre_actor(), privado.ahora())
        returning id into v_pago;
      if efectivo then perform privado.aplicar_pago(v_pago);
      else perform privado.avisar('central', 'Verifica la transferencia de ' || privado.pesos(v) || ' de ' || d.codigo || '.', d.id); end if;
    end if;
    perform privado.pasar(d.id, array['asignado'], 'recogido');
    perform privado.evento(d.id, 'Recogido', concat_ws(' · ', case when d.tipo = 'compra' then 'Compra de ' || privado.pesos(d.valor_producto) end, case when v > 0 then 'Pagó ' || privado.pesos(v) || ' al recoger' end));
  end loop;
  perform privado.avisar(una.emprendimiento_id::text, privado.rotulo(lista) || ' fue recogido y va en camino.', lista[1]);
  return null;
end $$;

create or replace function privado.j_domicilio(d public.domicilios, para text) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('id', d.id, 'codigo', d.codigo, 'envioId', d.envio_id, 'aceptarPrimeraCotizacion', nullif(d.aceptar_primera_cotizacion, false), 'tipo', nullif(d.tipo, 'envio'), 'destino', d.destino, 'emprendimientoId', d.emprendimiento_id, 'referencia', d.referencia, 'producto', d.producto,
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

create or replace function privado.ofertables(u public.usuarios) returns jsonb language sql stable set search_path = '' as $$
  with e as (
    select d.*, privado.juntas(d) as lista, privado.es_invitado(d.emprendimiento_id) as particular,
      coalesce((select z.nombre from public.zonas z where z.id = privado.zona_de(d.recogida_lat, d.recogida_lng)), 'Sin zona') as de
    from public.domicilios d where u.rol = 'movil' and d.estado = 'aceptado'
  ), f as (
    select e.*, particular and tipo <> 'compra' as casa,
      case when particular and tipo <> 'compra' then privado.sector(recogida_lat) else recogida_lat end as rlat, case when particular and tipo <> 'compra' then privado.sector(recogida_lng) else recogida_lng end as rlng,
      (select jsonb_agg(jsonb_build_object('zona', case when x.destino = 'pendiente' then 'Por definir' else (select z.nombre from public.zonas z where z.id = x.zona_id) end, 'lat', privado.sector(x.entrega_lat), 'lng', privado.sector(x.entrega_lng)) order by x.n) from public.domicilios x where x.id = any (lista)) as destinos
    from e where lista[1] = id
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', f.id, 'codigo', f.codigo, 'zona', f.de || ' → ' || (f.destinos #>> '{0,zona}'),
      'negocio', case when f.particular then 'Invitado' else (select p.nombre from public.emprendimientos p where p.id = f.emprendimiento_id) end,
      'recogida', jsonb_build_object('direccion', case when f.casa then 'Sector ' || f.de else f.recogida_direccion end, 'lat', f.rlat, 'lng', f.rlng),
      'destino', f.destinos -> 0, 'destinos', f.destinos, 'tipo', nullif(f.tipo, 'envio'), 'sinDestino', case when f.destino = 'pendiente' then true end, 'compra', case when f.tipo = 'compra' then f.valor_producto end,
      'distanciaKm', floor(privado.distancia_km(f.rlat, f.rlng, privado.sector(f.entrega_lat), privado.sector(f.entrega_lng)) * 10 + 0.5) / 10,
      'tarifa', coalesce((select sum((select c.importe from public.cotizaciones c where c.domicilio_id = t.v order by c.version desc limit 1)) from unnest(f.lista) t(v)), 0),
      'ofertado', exists (select 1 from public.ofertas o where o.domicilio_id = f.id and o.movil_id = u.id)))
      || jsonb_build_object('aRecogidaKm', (select round(privado.distancia_km(b.lat, b.lng, f.rlat, f.rlng)::numeric, 1) from public.ubicaciones b where b.movil_id = u.id)) order by f.n), '[]')
    from f
$$;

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
    when 'pedirMovil' then return privado.c_pedir_movil(x);
    when 'completarEntrega' then return privado.c_completar_entrega(x);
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

revoke execute on all functions in schema privado from public;

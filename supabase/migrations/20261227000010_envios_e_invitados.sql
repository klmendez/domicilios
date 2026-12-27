-- Envíos con varias entregas, y pedidos de invitados: sin cuenta, y también compras y vueltas.
-- Solo agrega datos: quien aún use la versión anterior de la aplicación sigue pidiendo igual.
alter table public.usuarios add column invitado boolean not null default false check (not invitado or rol = 'emprendimiento');
alter table public.domicilios add column envio_id uuid, add column tipo text not null default 'envio' check (tipo in ('envio', 'compra', 'vuelta'));
create index on public.domicilios (envio_id) where envio_id is not null;
-- 'recogida': lo que paga un invitado al entregar el paquete.
alter table public.pagos drop constraint pagos_tipo_check;
alter table public.pagos add constraint pagos_tipo_check check (tipo in ('abono', 'recaudo', 'posterior', 'recogida'));

-- ------------------------------------------------------------------- Consultas
create function privado.es_invitado(e uuid) returns boolean language sql stable set search_path = '' as $$ select coalesce((select invitado from public.usuarios where id = e), false) $$;
/* Entregas que salieron de una misma recogida, en el orden en que se pidieron. */
create function privado.del_envio(d public.domicilios) returns setof public.domicilios language sql stable set search_path = '' as
$$ select * from public.domicilios x where x.id = d.id or x.envio_id = d.envio_id order by x.n $$;
/* Hasta que se asigna, el envío se cotiza y se responde entero. */
create function privado.juntas(d public.domicilios) returns uuid[] language sql stable set search_path = '' as $$
  select case when d.estado in ('solicitado', 'cotizado', 'rechazado', 'aceptado')
    then (select array_agg(x.id order by x.n) from privado.del_envio(d) x where x.estado in ('solicitado', 'cotizado', 'rechazado', 'aceptado')) else array[d.id] end
$$;
create function privado.rotulo(lista uuid[]) returns text language sql stable set search_path = '' as $$
  select codigo || case when cardinality(lista) > 1 then ' con ' || cardinality(lista) || ' entregas' else '' end from public.domicilios where id = lista[1]
$$;
create function privado.exigir_todas(d public.domicilios, ids uuid[], verbo text) returns uuid[] language plpgsql stable set search_path = '' as $$
declare lista uuid[] := privado.juntas(d);
begin
  perform privado.exigir(cardinality(ids) = cardinality(lista) and ids @> lista, verbo || ' juntas las ' || cardinality(lista) || ' entregas de ' || privado.rotulo(lista[1:1]) || '.');
  return lista;
end $$;
/* Lo que un invitado paga al domiciliario cuando recoge. Un negocio no paga ahí: se le suma a su cuenta. */
create function privado.cobro_al_recoger(d public.domicilios) returns bigint language sql stable set search_path = '' as $$
  select case when not privado.es_invitado(d.emprendimiento_id) then 0 else greatest(0,
    (select coalesce(sum(c.importe), 0) from public.cargos c where c.domicilio_id = d.id and c.concepto = 'domicilio' and c.deudor = 'emprendimiento' and not c.anulado) -
    (select coalesce(sum(p.importe), 0) from public.pagos p where p.domicilio_id = d.id and p.tipo = 'recogida' and p.estado <> 'rechazado')) end::bigint
$$;

create or replace function privado.impedimento(m uuid, suponer_disponible boolean default false) returns text language plpgsql stable set search_path = '' as $$
declare v text;
begin
  if (select estado from public.usuarios where id = m) is distinct from 'aprobada' then return 'La cuenta no está aprobada'; end if;
  select tipo into v from public.documentos where movil_id = m and vence < privado.ahora() order by tipo limit 1;
  if found then return case v when 'soat' then 'SOAT vencido' else 'Licencia vencida' end; end if;
  if exists (select 1 from public.documentos where movil_id = m and estado <> 'aprobado') then return 'Documentos sin aprobar'; end if;
  if not suponer_disponible and not (select disponible from public.moviles where id = m) then return 'No está disponible'; end if;
  -- Un envío con varias entregas ocupa un solo cupo.
  if (select count(distinct coalesce(d.envio_id, d.id)) from public.asignaciones a join public.domicilios d on d.id = a.domicilio_id where a.movil_id = m and a.cerrada is null) >= (select limite_por_movil from public.configuracion)
    then return 'Alcanzó el límite de servicios'; end if;
  return null;
end $$;

-- ------------------------------------------------------- Piezas de los comandos
/* Un aviso por envío a quien se ofreció y no lo lleva. */
create function privado.soltar_ofertas(lista uuid[], texto text, menos uuid default null) returns void language plpgsql set search_path = '' as $$
begin
  perform privado.avisar(o.movil_id::text, privado.rotulo(lista) || ' ' || texto)
    from (select movil_id from public.ofertas where domicilio_id = any (lista) and movil_id is distinct from menos group by movil_id order by min(n)) o;
  delete from public.ofertas where domicilio_id = any (lista);
end $$;
create or replace function privado.cerrar(d uuid) returns void language plpgsql set search_path = '' as $$
begin
  update public.asignaciones set cerrada = privado.ahora() where domicilio_id = d and cerrada is null;
  -- Si el envío sigue con sus otras entregas, quien se ofreció sigue en pie.
  if exists (select 1 from public.domicilios x, privado.del_envio(x) y where x.id = d and y.id <> d and y.estado = 'aceptado') then delete from public.ofertas where domicilio_id = d;
  else perform privado.soltar_ofertas(array[d], 'ya no está disponible.'); end if;
  update public.domicilios set cerrado = privado.ahora() where id = d;
  -- El enlace deja de servir poco después de terminar el servicio.
  update public.enlaces set vence = least(vence, privado.ahora() + interval '2 hours') where domicilio_id = d;
end $$;

create or replace function privado.aplicar_pago(p_pago uuid) returns void language plpgsql set search_path = '' as $$
declare p public.pagos; d public.domicilios; c record; saldo bigint; resto bigint; v bigint;
begin
  select * into p from public.pagos where id = p_pago;
  d := privado.domicilio(p.domicilio_id);
  if p.tipo = 'recogida' then
    update public.pagos set estado = 'verificado' where id = p.id;
    perform privado.movimiento('emprendimiento', d.emprendimiento_id, 'Pago al recoger ' || d.codigo, -p.importe, d.id);
    if p.receptor = 'movil' then perform privado.movimiento('movil', p.movil_id, 'Efectivo recaudado ' || d.codigo, p.importe, d.id); end if;
    return;
  end if;
  -- RFN04: un abono previo solo reduce el saldo del producto.
  select coalesce(sum(privado.saldo_cargo(g.id)), 0) into saldo from public.cargos g
    where g.domicilio_id = d.id and g.deudor = 'destinatario' and not g.anulado and (p.tipo <> 'abono' or g.concepto = 'producto');
  perform privado.exigir(p.importe <= saldo, 'El pago de ' || privado.pesos(p.importe) || ' supera el saldo pendiente de ' || privado.pesos(saldo) || '.');
  resto := p.importe;
  -- Primero lo que se debe al propio receptor, para reducir los cruces de dinero.
  for c in select g.id, g.acreedor, privado.saldo_cargo(g.id) as saldo from public.cargos g
    where g.domicilio_id = d.id and g.deudor = 'destinatario' and not g.anulado and (p.tipo <> 'abono' or g.concepto = 'producto')
    order by ((p.receptor = 'central') = (g.acreedor = 'central')) desc, g.n
  loop
    v := least(resto, c.saldo);
    continue when v <= 0;
    insert into public.aplicaciones (pago_id, cargo_id, importe) values (p.id, c.id, v);
    resto := resto - v;
    if c.acreedor = 'emprendimiento' and p.receptor <> 'emprendimiento' then
      perform privado.movimiento('emprendimiento', d.emprendimiento_id, 'Producto recaudado ' || d.codigo, -v, d.id);
    end if;
    if c.acreedor = 'central' and p.receptor = 'emprendimiento' then
      perform privado.movimiento('emprendimiento', d.emprendimiento_id, 'Domicilio recibido por el emprendimiento ' || d.codigo, v, d.id);
    end if;
  end loop;
  update public.pagos set estado = 'verificado' where id = p.id;
  if p.receptor = 'movil' then perform privado.movimiento('movil', p.movil_id, 'Efectivo recaudado ' || d.codigo, p.importe, d.id); end if;
end $$;

-- ------------------------------------------------------------------ Operación

create or replace function privado.c_crear_domicilio(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.actor(); e uuid := (x ->> 'emprendimientoId')::uuid; v_valor bigint; v_zona uuid; num int; d public.domicilios;
  v_tipo text := coalesce(x ->> 'tipo', 'envio'); v_otras jsonb := coalesce(nullif(x -> 'otras', 'null'), '[]'); v_envio uuid; r jsonb := x -> 'recogida'; y jsonb; lista uuid[] := '{}';
begin
  perform privado.exigir(case when u.rol = 'emprendimiento' then e = u.id else privado.permiso(u, 'despacho') end, 'Tu perfil no tiene permiso para esta acción.');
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
        recogida_direccion, recogida_lat, recogida_lng, entrega_direccion, entrega_lat, entrega_lng, zona_id, indicaciones, quien_paga, envio_id, tipo, estado, codigo_entrega, creado)
      values ('DOM-' || num, e, coalesce(y ->> 'referencia', ''), y ->> 'producto', v_valor, y #>> '{destinatario,nombre}', y #>> '{destinatario,telefono}',
        r #>> '{direccion}', (r #>> '{lat}')::float8, (r #>> '{lng}')::float8,
        y #>> '{entrega,direccion}', (y #>> '{entrega,lat}')::float8, (y #>> '{entrega,lng}')::float8, v_zona, coalesce(y ->> 'indicaciones', ''), y ->> 'quienPaga', v_envio, v_tipo, 'solicitado',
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

create or replace function privado.c_cotizar(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.central('despacho'); d public.domicilios; v int; v_total bigint := 0; lista uuid[]; r record;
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
    insert into public.cotizaciones (domicilio_id, version, importe, creada, autor_id, vence)
      values (d.id, v, r.importe, privado.ahora(), u.id, privado.ahora() + (select vigencia_cotizacion_min from public.configuracion) * interval '1 minute');
    perform privado.evento(d.id, 'Cotizado', privado.pesos(r.importe) || ' · versión ' || v);
    perform privado.auditar('Precio', d.codigo || ': cotización v' || v || ' por ' || privado.pesos(r.importe));
  end loop;
  perform privado.soltar_ofertas(lista, 'ya no está disponible.');
  perform privado.avisar(d.emprendimiento_id::text, privado.rotulo(lista) || ' cotizado en ' || privado.pesos(v_total) || '. Acéptalo o recházalo.', lista[1]);
  return null;
end $$;
create or replace function privado.c_responder_cotizacion(x jsonb) returns text language plpgsql set search_path = '' as $$
declare d public.domicilios := privado.domicilio_propio((x ->> 'domicilioId')::uuid); c public.cotizaciones; acepta_ boolean := coalesce((x ->> 'acepta')::boolean, false); parte bigint; m record; r record; lista uuid[];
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
    perform privado.evento(d.id, 'Cotización aceptada', privado.pesos(c.importe) || ': destinatario ' || privado.pesos(c.importe - parte) || ', emprendimiento ' || privado.pesos(parte));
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

create or replace function privado.c_ofertar(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('movil'); d public.domicilios := privado.domicilio((x ->> 'domicilioId')::uuid); imp text; lista uuid[];
begin
  perform privado.exigir(d.estado = 'aceptado', 'Este servicio ya no está disponible.');
  imp := privado.impedimento(u.id);
  perform privado.exigir(imp is null, 'No puedes ofertar: ' || lower(imp) || '.');
  if exists (select 1 from public.ofertas where domicilio_id = d.id and movil_id = u.id) then return null; end if;
  lista := privado.juntas(d);
  insert into public.ofertas (domicilio_id, movil_id, fecha) select t.v, u.id, privado.ahora() from unnest(lista) with ordinality t(v, i) order by t.i;
  perform privado.avisar('central', privado.nombre_movil(u.id) || ' ofertó por ' || privado.rotulo(lista) || '.', lista[1]);
  return null;
end $$;
create or replace function privado.c_retirar_oferta(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('movil');
begin
  delete from public.ofertas where movil_id = u.id and domicilio_id in (select y.id from public.domicilios d, privado.del_envio(d) y where d.id = (x ->> 'domicilioId')::uuid);
  return null;
end $$;
create or replace function privado.c_asignar(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.central('despacho'); una public.domicilios := privado.domicilio((x ->> 'domicilioId')::uuid); m uuid := (x ->> 'movilId')::uuid; d record; lista uuid[];
  previa public.asignaciones := privado.vigente((x ->> 'domicilioId')::uuid); imp text; v_motivo text; hay boolean;
begin
  hay := previa.id is not null;
  -- Dos operadores que asignan a la vez: solo gana el primero.
  perform privado.exigir(previa.id::text is not distinct from x ->> 'asignacionPrevia', 'Otra persona ya cambió la asignación de ' || una.codigo || '.');
  perform privado.exigir(previa.movil_id is distinct from m, 'El servicio ya está asignado a ese móvil.');
  perform privado.existe_contraparte('movil', m);
  imp := privado.impedimento(m);
  perform privado.exigir(imp is null, privado.nombre_movil(m) || ' no puede recibir el servicio: ' || lower(imp) || '.');
  -- Un envío nunca se reparte entre dos móviles: pasa todo lo que falte por entregar.
  lista := case when hay then (select array_agg(y.id order by y.n) from privado.del_envio(una) y where (privado.vigente(y.id)).id is not null) else privado.juntas(una) end;
  for d in select * from public.domicilios where id = any (lista) order by n loop
    perform privado.exigir(d.id = una.id or d.estado <> 'novedad', 'Resuelve primero la novedad de ' || d.codigo || '.');
  end loop;
  if hay then
    v_motivo := privado.texto(x ->> 'motivo', 'El motivo de la reasignación');
    perform privado.avisar(previa.movil_id::text, privado.rotulo(lista) || ' fue reasignado a otro móvil.');
  end if;
  for d in select * from public.domicilios where id = any (lista) order by n loop
    update public.asignaciones set cerrada = privado.ahora() where domicilio_id = d.id and cerrada is null;
    -- Una devolución sigue siendo devolución aunque cambie de móvil.
    if d.estado <> 'devolucion_en_curso' then
      perform privado.pasar(d.id, case when hay then array['asignado', 'recogido'] else array['aceptado'] end, 'asignado');
    end if;
    insert into public.asignaciones (domicilio_id, movil_id, fecha) values (d.id, m, privado.ahora());
    perform privado.evento(d.id, case when hay then 'Reasignado' else 'Asignado' end, privado.nombre_movil(m) || coalesce(' · ' || v_motivo, ''));
    perform privado.auditar('Asignación', d.codigo || ' → ' || privado.nombre_movil(m) || case when hay then ' (antes ' || privado.nombre_movil(previa.movil_id) || ': ' || v_motivo || ')' else '' end);
  end loop;
  perform privado.soltar_ofertas(lista, 'quedó con otro móvil.', m);
  perform privado.avisar(m::text, 'Te asignaron ' || privado.rotulo(lista) || '.', lista[1]);
  perform privado.avisar(una.emprendimiento_id::text, privado.rotulo(lista) || ' asignado a ' || privado.nombre_movil(m) || '.', lista[1]);
  return null;
end $$;
create or replace function privado.c_recoger(x jsonb) returns text language plpgsql set search_path = '' as $$
declare una public.domicilios := privado.domicilio_asignado((x ->> 'domicilioId')::uuid); d public.domicilios; lista uuid[]; v_id uuid; total bigint; v bigint; v_compra bigint; v_pago uuid;
  cobro jsonb := nullif(x -> 'cobro', 'null'); efectivo boolean := cobro ->> 'medio' = 'efectivo';
begin
  perform privado.exigir(una.estado = 'asignado', 'El domicilio ' || una.codigo || ' cambió de estado. Revisa la información actualizada.');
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
drop function privado.soltar_ofertas(uuid, text, uuid);

-- ------------------------------------------------------------------- Invitados
/* Pedir sin crear una cuenta. La aplicación genera un acceso que solo existe en ese equipo; así el invitado
   usa las mismas reglas y pantallas que un negocio, y nadie más ve sus pedidos. */
create function public.registrar_invitado(usuario text, clave text, datos jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_nombre text := privado.texto(datos ->> 'nombre', 'El nombre'); v_telefono text := privado.limpio(datos ->> 'telefono'); v_cifras text := regexp_replace(coalesce(datos ->> 'telefono', ''), '\D', '', 'g');
begin
  perform pg_advisory_xact_lock(20261226);
  perform privado.exigir(octet_length(datos::text) < 5000 and length(v_nombre) <= 80, 'Los datos son demasiado largos.');
  perform privado.exigir(length(v_cifras) between 7 and 20 and length(v_telefono) <= 30, 'Escribe un teléfono válido.');
  perform privado.exigir(usuario ~ '^invitado-[0-9a-f]{16}$' and length(clave) >= 32, 'No se pudo abrir el acceso de invitado.');
  -- Freno contra abusos: por celular y en total.
  perform privado.exigir((select count(*) < 5 from public.usuarios u where u.invitado and u.creado > privado.ahora() - interval '1 day' and right(regexp_replace(u.telefono, '\D', '', 'g'), 10) = right(v_cifras, 10))
    and (select count(*) < 40 from public.usuarios u where u.invitado and u.creado > privado.ahora() - interval '1 hour'), 'Hay muchas solicitudes en este momento. Llama a la central.');
  v_id := privado.crear_acceso(usuario, clave);
  insert into public.usuarios (id, usuario, nombre, correo, telefono, rol, invitado, estado, creado)
    values (v_id, registrar_invitado.usuario, v_nombre, registrar_invitado.usuario || '@invitados.domi.invalid', v_telefono, 'emprendimiento', true, 'aprobada', privado.ahora());
  insert into public.emprendimientos (id, nombre, direccion, lat, lng)
    values (v_id, v_nombre, privado.texto(datos #>> '{punto,direccion}', 'La dirección'), (datos #>> '{punto,lat}')::float8, (datos #>> '{punto,lng}')::float8);
  return v_id::text;
end $$;
revoke execute on function public.registrar_invitado(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.registrar_invitado(text, text, jsonb) to anon, authenticated;

-- -------------------------------------------------------------------- Lectura

create or replace function privado.j_usuario(u public.usuarios) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('id', u.id, 'usuario', u.usuario, 'nombre', u.nombre, 'correo', u.correo, 'telefono', u.telefono, 'rol', u.rol,
    'subrol', u.subrol, 'invitado', nullif(u.invitado, false), 'estado', u.estado, 'motivoEstado', u.motivo_estado, 'creado', privado.ms(u.creado)))
$$;

create or replace function privado.j_contacto(u public.usuarios) returns jsonb language sql immutable set search_path = '' as
$$ select jsonb_strip_nulls(jsonb_build_object('id', u.id, 'nombre', '', 'correo', '', 'telefono', u.telefono, 'rol', u.rol, 'invitado', nullif(u.invitado, false), 'estado', u.estado, 'creado', 0)) $$;

create or replace function privado.j_domicilio(d public.domicilios, para text) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('id', d.id, 'codigo', d.codigo, 'envioId', d.envio_id, 'tipo', nullif(d.tipo, 'envio'), 'emprendimientoId', d.emprendimiento_id, 'referencia', d.referencia, 'producto', d.producto,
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

/* Antes de asignarse, el móvil ve de dónde a dónde: el negocio con su dirección, y solo el sector de las entregas (RF09, RO11).
   La casa de un invitado se protege igual. Un envío con varias entregas es un solo renglón. */
create or replace function privado.ofertables(u public.usuarios) returns jsonb language sql stable set search_path = '' as $$
  with e as (
    select d.*, privado.juntas(d) as lista, privado.es_invitado(d.emprendimiento_id) as particular,
      coalesce((select z.nombre from public.zonas z where z.id = privado.zona_de(d.recogida_lat, d.recogida_lng)), 'Sin zona') as de
    from public.domicilios d where u.rol = 'movil' and d.estado = 'aceptado'
  ), f as (
    select e.*, particular and tipo <> 'compra' as casa,
      case when particular and tipo <> 'compra' then privado.sector(recogida_lat) else recogida_lat end as rlat, case when particular and tipo <> 'compra' then privado.sector(recogida_lng) else recogida_lng end as rlng,
      (select jsonb_agg(jsonb_build_object('zona', (select z.nombre from public.zonas z where z.id = x.zona_id), 'lat', privado.sector(x.entrega_lat), 'lng', privado.sector(x.entrega_lng)) order by x.n) from public.domicilios x where x.id = any (lista)) as destinos
    from e where lista[1] = id
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', f.id, 'codigo', f.codigo, 'zona', f.de || ' → ' || (f.destinos #>> '{0,zona}'),
      'negocio', case when f.particular then 'Invitado' else (select p.nombre from public.emprendimientos p where p.id = f.emprendimiento_id) end,
      'recogida', jsonb_build_object('direccion', case when f.casa then 'Sector ' || f.de else f.recogida_direccion end, 'lat', f.rlat, 'lng', f.rlng),
      'destino', f.destinos -> 0, 'destinos', f.destinos, 'tipo', nullif(f.tipo, 'envio'), 'compra', case when f.tipo = 'compra' then f.valor_producto end,
      'distanciaKm', floor(privado.distancia_km(f.rlat, f.rlng, privado.sector(f.entrega_lat), privado.sector(f.entrega_lng)) * 10 + 0.5) / 10,
      'tarifa', (select sum((select c.importe from public.cotizaciones c where c.domicilio_id = t.v order by c.version desc limit 1)) from unnest(f.lista) t(v)),
      'ofertado', exists (select 1 from public.ofertas o where o.domicilio_id = f.id and o.movil_id = u.id)))
      || jsonb_build_object('aRecogidaKm', (select round(privado.distancia_km(b.lat, b.lng, f.rlat, f.rlng)::numeric, 1) from public.ubicaciones b where b.movil_id = u.id)) order by f.n), '[]')
    from f
$$;

/* Igual que antes; el móvil también recibe lo que debe cobrarle a un invitado al recoger. */
create or replace function privado.leer() returns jsonb language plpgsql stable set search_path = '' as $$
declare u public.usuarios; v uuid[]; r jsonb; ok boolean; central boolean; pos jsonb;
begin
  select * into u from public.usuarios where id = auth.uid();
  ok := coalesce(u.estado = 'aprobada', false);
  central := ok and u.rol = 'central';
  r := jsonb_build_object('ahora', privado.ms(privado.ahora()), 'version', 1, 'consecutivo', jsonb_build_object('domicilio', 0, 'liquidacion', 0, 'movil', 0), 'procesados', '{}'::jsonb,
    'configuracion', (select jsonb_build_object('limitePorMovil', limite_por_movil, 'vigenciaCotizacionMin', vigencia_cotizacion_min, 'vigenciaEnlaceHoras', vigencia_enlace_horas, 'abre', abre, 'cierra', cierra) from public.configuracion),
    'zonas', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'nombre', z.nombre, 'lat', z.lat, 'lng', z.lng, 'radioKm', z.radio_km, 'tarifa', case when ok then z.tarifa else 0 end, 'activa', z.activa) order by z.n), '[]')
      from public.zonas z where ok or z.activa));
  if not ok then
    -- Sin sesión, o con la cuenta sin aprobar: solo las zonas y los datos propios.
    return r || jsonb_build_object('usuarios', case when u.id is null then '[]' else jsonb_build_array(privado.j_usuario(u)) end,
      'moviles', (select coalesce(jsonb_agg(privado.j_movil(m, true)), '[]') from public.moviles m where m.id = u.id),
      'emprendimientos', (select coalesce(jsonb_agg(privado.j_emprendimiento(e, true)), '[]') from public.emprendimientos e where e.id = u.id),
      'domicilios', '[]'::jsonb, 'ofertas', '[]'::jsonb, 'asignaciones', '[]'::jsonb, 'eventos', '[]'::jsonb, 'cargos', '[]'::jsonb, 'pagos', '[]'::jsonb, 'entregas', '[]'::jsonb,
      'movimientos', '[]'::jsonb, 'liquidaciones', '[]'::jsonb, 'notificaciones', '[]'::jsonb, 'auditoria', '[]'::jsonb, 'alcance', jsonb_build_object('ofertables', '[]'::jsonb, 'historial', '[]'::jsonb));
  end if;
  v := privado.visibles(u);
  pos := privado.ubicaciones(u);
  r := r || jsonb_build_object(
    'usuarios', (select jsonb_agg(case when central or y.id = u.id then privado.j_usuario(y) else privado.j_contacto(y) end order by y.n) from public.usuarios y
      where central or y.id = u.id
        or (u.rol = 'movil' and y.id in (select d.emprendimiento_id from public.domicilios d where d.id = any (v)))
        or (u.rol = 'emprendimiento' and y.id in (select a.movil_id from public.asignaciones a where a.domicilio_id = any (v) and a.cerrada is null))),
    'moviles', (select coalesce(jsonb_agg(privado.j_movil(m, central or m.id = u.id) || case when pos ? m.id::text then jsonb_build_object('ubicacion', pos -> m.id::text) else '{}' end order by y.n), '[]')
      from public.moviles m join public.usuarios y on y.id = m.id
      where central or m.id = u.id or (u.rol = 'emprendimiento' and m.id in (select a.movil_id from public.asignaciones a where a.domicilio_id = any (v)))),
    'emprendimientos', (select coalesce(jsonb_agg(privado.j_emprendimiento(e, central or e.id = u.id) order by y.n), '[]') from public.emprendimientos e join public.usuarios y on y.id = e.id
      where central or e.id = u.id or (u.rol = 'movil' and e.id in (select d.emprendimiento_id from public.domicilios d where d.id = any (v)))),
    'domicilios', (select coalesce(jsonb_agg(privado.j_domicilio(d, u.rol) order by d.n), '[]') from public.domicilios d where d.id = any (v)),
    'ofertas', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'domicilioId', o.domicilio_id, 'movilId', o.movil_id, 'fecha', privado.ms(o.fecha)) order by o.n), '[]')
      from public.ofertas o where central or o.movil_id = u.id),
    'asignaciones', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', a.id, 'domicilioId', a.domicilio_id, 'movilId', a.movil_id, 'fecha', privado.ms(a.fecha), 'cerrada', privado.ms(a.cerrada))) order by a.n), '[]')
      from public.asignaciones a where a.domicilio_id = any (v) and (u.rol <> 'movil' or a.movil_id = u.id)),
    'eventos', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', x.id, 'domicilioId', x.domicilio_id, 'titulo', x.titulo, 'detalle', x.detalle, 'actor', x.actor, 'fecha', privado.ms(x.fecha),
        'capturado', privado.ms(x.capturado), 'inconsistencia', x.inconsistencia)) order by x.n), '[]')
      from public.eventos x where u.rol <> 'movil' and x.domicilio_id = any (v)),
    'cargos', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', c.id, 'domicilioId', c.domicilio_id, 'emprendimientoId', c.emprendimiento_id, 'concepto', c.concepto, 'deudor', c.deudor, 'acreedor', c.acreedor,
        'importe', c.importe, 'fecha', privado.ms(c.fecha), 'anulado', c.anulado, 'periodo', c.periodo)) order by c.n), '[]')
      from public.cargos c where (c.domicilio_id = any (v) and (u.rol <> 'movil' or c.deudor = 'destinatario' or (c.concepto = 'domicilio' and privado.es_invitado(c.emprendimiento_id))))
        or (c.domicilio_id is null and c.fecha > privado.ventana() and (central or c.emprendimiento_id = u.id))),
    'pagos', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', p.id, 'domicilioId', p.domicilio_id, 'tipo', p.tipo, 'importe', p.importe, 'medio', p.medio, 'receptor', p.receptor, 'movilId', p.movil_id,
        'referencia', case when u.rol = 'movil' then '' else p.referencia end, 'estado', p.estado, 'registradoPor', p.registrado_por, 'fecha', privado.ms(p.fecha),
        'aplicaciones', (select coalesce(jsonb_agg(jsonb_build_object('cargoId', a.cargo_id, 'importe', a.importe) order by a.n), '[]') from public.aplicaciones a where a.pago_id = p.id))) order by p.n), '[]')
      from public.pagos p where p.domicilio_id = any (v)),
    'entregas', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'movilId', e.movil_id, 'importe', e.importe, 'medio', e.medio, 'referencia', e.referencia, 'estado', e.estado, 'fecha', privado.ms(e.fecha)) order by e.n), '[]')
      from public.entregas_dinero e where (central or e.movil_id = u.id) and (e.estado = 'informado' or e.fecha > privado.ventana())),
    'movimientos', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', m.id, 'contraparte', m.contraparte, 'contraparteId', m.contraparte_id, 'domicilioId', m.domicilio_id, 'concepto', m.concepto,
        'importe', m.importe, 'fecha', privado.ms(m.fecha), 'liquidacionId', m.liquidacion_id)) order by m.n), '[]')
      from public.movimientos m left join public.liquidaciones l on l.id = m.liquidacion_id where (central or m.contraparte_id = u.id) and (l.id is null or l.fecha > privado.ventana())),
    'liquidaciones', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'codigo', l.codigo, 'contraparte', l.contraparte, 'contraparteId', l.contraparte_id, 'desde', privado.ms(l.desde), 'hasta', privado.ms(l.hasta),
        'esperado', l.esperado, 'pagado', l.pagado, 'diferencia', l.diferencia, 'nota', l.nota, 'autorId', l.autor_id, 'fecha', privado.ms(l.fecha)) order by l.n), '[]')
      from public.liquidaciones l where (central or l.contraparte_id = u.id) and l.fecha > privado.ventana()));
  return r || jsonb_build_object(
    'notificaciones', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', x.id, 'para', x.para, 'texto', x.texto, 'domicilioId', x.domicilio_id, 'fecha', privado.ms(x.fecha), 'leida', x.leida)) order by x.n), '[]')
      from (select * from public.notificaciones where para = case when central then 'central' else u.id::text end order by n desc limit 60) x),
    'auditoria', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'fecha', privado.ms(x.fecha), 'actor', x.actor, 'accion', x.accion, 'detalle', x.detalle) order by x.n), '[]')
      from (select * from public.auditoria where privado.permiso(u, 'auditoria') order by n desc limit 1000) x),
    'alcance', jsonb_build_object(
      -- Lo único que ve un móvil antes de que le asignen el servicio (RF09): sin direcciones ni personas.
      'ofertables', privado.ofertables(u),
      -- Historial del móvil sin datos personales (RF10).
      'historial', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'domicilioId', d.id, 'codigo', d.codigo, 'estado', d.estado, 'zona', (select z.nombre from public.zonas z where z.id = d.zona_id),
          'cerrada', privado.ms(a.cerrada), 'recaudado', (select coalesce(sum(p.importe), 0) from public.pagos p where p.domicilio_id = d.id and p.movil_id = u.id and p.estado <> 'rechazado')) order by a.cerrada desc, a.n), '[]')
        from public.asignaciones a join public.domicilios d on d.id = a.domicilio_id where u.rol = 'movil' and a.movil_id = u.id and a.cerrada > privado.ventana())));
end $$;

revoke execute on all functions in schema privado from public;

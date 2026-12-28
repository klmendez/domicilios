-- La central solo cobra a cada móvil una cuota por el día. El domicilio es del móvil y el producto va directo al negocio:
-- el móvil se lo paga al recoger o se lo entrega después, y el negocio confirma. Los movimientos y las liquidaciones quedan
-- como historia: ninguna acción los crea ya.

alter table public.configuracion add column cuota_diaria bigint not null default 0 check (cuota_diaria >= 0);
alter table public.cargos drop constraint cargos_acreedor_check;
alter table public.cargos add constraint cargos_acreedor_check check (acreedor in ('emprendimiento', 'central', 'movil'));
update public.cargos set acreedor = 'movil' where acreedor = 'central' and concepto in ('producto', 'domicilio', 'devolucion', 'cancelacion');

create table public.cuotas (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  movil_id uuid not null references public.moviles (id),
  dia date not null,
  importe bigint not null check (importe >= 0),
  medio text not null check (medio in ('efectivo', 'nequi', 'daviplata', 'transferencia')),
  referencia text not null,
  estado text not null check (estado in ('informada', 'pagada', 'habilitada', 'rechazada')),
  registrado_por text not null,
  fecha timestamptz not null
);
create index on public.cuotas (movil_id, dia);
create unique index on public.cuotas (movil_id, dia) where estado = 'pagada';
create table public.rendiciones (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  domicilio_id uuid not null references public.domicilios (id),
  movil_id uuid not null references public.moviles (id),
  emprendimiento_id uuid not null references public.emprendimientos (id),
  importe bigint not null check (importe > 0),
  momento text not null check (momento in ('recoger', 'despues')),
  estado text not null check (estado in ('informada', 'confirmada', 'rechazada', 'devuelta')),
  fecha timestamptz not null
);
create index on public.rendiciones (domicilio_id);
create index on public.rendiciones (movil_id);
create index on public.rendiciones (emprendimiento_id);
alter table public.cuotas enable row level security;
alter table public.rendiciones enable row level security;
revoke all on public.cuotas, public.rendiciones from anon, authenticated;

-- ------------------------------------------------------------------- Consultas
create function privado.dia() returns date language sql stable set search_path = '' as $$ select (privado.ahora() at time zone 'America/Bogota')::date $$;
/* Sin cuota no hay solicitudes, salvo que la central lo habilite. */
create function privado.con_acceso(m uuid) returns boolean language sql stable set search_path = '' as $$
  select (select cuota_diaria from public.configuracion) = 0 or exists (select 1 from public.cuotas where movil_id = m and dia = privado.dia() and estado in ('pagada', 'habilitada'))
$$;
create function privado.saldo_producto(d uuid) returns bigint language sql stable set search_path = '' as $$
  select coalesce(sum(privado.saldo_cargo(id)), 0)::bigint from public.cargos where domicilio_id = d and deudor = 'destinatario' and acreedor = 'emprendimiento' and not anulado
$$;
/* Lo que el móvil ya le dio al negocio, salvo lo que el negocio dice no haber recibido. */
create function privado.rendido(d uuid) returns bigint language sql stable set search_path = '' as $$
  select coalesce(sum(importe), 0)::bigint from public.rendiciones where domicilio_id = d and estado in ('informada', 'confirmada')
$$;
create function privado.adelantado(d uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.rendiciones where domicilio_id = d and momento = 'recoger' and estado in ('informada', 'confirmada'))
$$;
create function privado.ultimo_movil(d uuid) returns uuid language sql stable set search_path = '' as $$
  select movil_id from public.asignaciones where domicilio_id = d order by n desc limit 1
$$;
create function privado.ultima_asignacion(d uuid) returns uuid language sql stable set search_path = '' as $$
  select id from public.asignaciones where domicilio_id = d order by n desc limit 1
$$;
/* Lo que un móvil cobró por productos y todavía les debe a los negocios. */
create function privado.por_rendir(m uuid) returns table (domicilio_id uuid, n bigint, codigo text, emprendimiento_id uuid, importe bigint) language sql stable set search_path = '' as $$
  select d.id, d.n, d.codigo, d.emprendimiento_id, x.debe from public.domicilios d,
    lateral (select (coalesce((select sum(a.importe) from public.aplicaciones a join public.pagos p on p.id = a.pago_id join public.cargos g on g.id = a.cargo_id
      where g.domicilio_id = d.id and g.acreedor = 'emprendimiento' and not g.anulado and p.receptor = 'movil' and p.estado = 'verificado'), 0) - privado.rendido(d.id))::bigint as debe) x
  where d.id in (select a.domicilio_id from public.asignaciones a where a.movil_id = m) and privado.ultimo_movil(d.id) = m and x.debe > 0
$$;
/* La parte del domicilio que paga quien envía, en la mano del domiciliario al recoger. */
create or replace function privado.cobro_al_recoger(d public.domicilios) returns bigint language sql stable set search_path = '' as $$
  select greatest(0,
    (select coalesce(sum(c.importe), 0) from public.cargos c where c.domicilio_id = d.id and c.concepto = 'domicilio' and c.deudor = 'emprendimiento' and not c.anulado) -
    (select coalesce(sum(p.importe), 0) from public.pagos p where p.domicilio_id = d.id and p.tipo = 'recogida' and p.estado <> 'rechazado'))::bigint
$$;
create or replace function privado.impedimento(m uuid, suponer_disponible boolean default false) returns text language plpgsql stable set search_path = '' as $$
declare v text;
begin
  if (select estado from public.usuarios where id = m) is distinct from 'aprobada' then return 'La cuenta no está aprobada'; end if;
  select tipo into v from public.documentos where movil_id = m and vence < privado.ahora() order by tipo limit 1;
  if found then return case v when 'soat' then 'SOAT vencido' else 'Licencia vencida' end; end if;
  if exists (select 1 from public.documentos where movil_id = m and estado <> 'aprobado') then return 'Documentos sin aprobar'; end if;
  if not privado.con_acceso(m) then return 'Falta la cuota de hoy'; end if;
  if not suponer_disponible and not (select disponible from public.moviles where id = m) then return 'No está disponible'; end if;
  -- Un envío con varias entregas ocupa un solo cupo.
  if (select count(distinct coalesce(d.envio_id, d.id)) from public.asignaciones a join public.domicilios d on d.id = a.domicilio_id where a.movil_id = m and a.cerrada is null) >= (select limite_por_movil from public.configuracion)
    then return 'Alcanzó el límite de servicios'; end if;
  return null;
end $$;

-- ------------------------------------------------------- Piezas de los comandos
/* Lo que quien pidió le paga al móvil fuera del domicilio: una devolución o una cancelación. */
create function privado.cobrar_para_movil(d public.domicilios, p_concepto text, p_importe bigint) returns void language plpgsql set search_path = '' as $$
begin
  if p_importe > 0 then perform privado.cargo(d.id, d.emprendimiento_id, p_concepto, 'emprendimiento', 'movil', p_importe); end if;
end $$;
create function privado.nombre_negocio(e uuid) returns text language sql stable set search_path = '' as $$ select nombre from public.emprendimientos where id = e $$;

create or replace function privado.aplicar_pago(p_pago uuid) returns void language plpgsql set search_path = '' as $$
declare p public.pagos; c record; saldo bigint; resto bigint; v bigint;
begin
  select * into p from public.pagos where id = p_pago;
  if p.tipo = 'recogida' then
    update public.pagos set estado = 'verificado' where id = p.id;
    return;
  end if;
  -- RFN04: lo que recibe el negocio solo reduce el saldo de su producto.
  select coalesce(sum(privado.saldo_cargo(g.id)), 0) into saldo from public.cargos g
    where g.domicilio_id = p.domicilio_id and g.deudor = 'destinatario' and not g.anulado and (p.receptor <> 'emprendimiento' or g.acreedor = 'emprendimiento');
  perform privado.exigir(p.importe <= saldo, 'El pago de ' || privado.pesos(p.importe) || ' supera el saldo pendiente de ' || privado.pesos(saldo) || '.');
  resto := p.importe;
  -- Primero lo que se debe al propio receptor, para reducir los cruces de dinero.
  for c in select g.id, privado.saldo_cargo(g.id) as saldo from public.cargos g
    where g.domicilio_id = p.domicilio_id and g.deudor = 'destinatario' and not g.anulado and (p.receptor <> 'emprendimiento' or g.acreedor = 'emprendimiento')
    order by (p.receptor = g.acreedor) desc, g.n
  loop
    v := least(resto, c.saldo);
    continue when v <= 0;
    insert into public.aplicaciones (pago_id, cargo_id, importe) values (p.id, c.id, v);
    resto := resto - v;
  end loop;
  update public.pagos set estado = 'verificado' where id = p.id;
end $$;

create or replace function privado.c_asignar(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.central('despacho'); una public.domicilios := privado.domicilio((x ->> 'domicilioId')::uuid); m uuid := (x ->> 'movilId')::uuid; d record; lista uuid[];
  v_adelanto bigint; previa public.asignaciones := privado.vigente((x ->> 'domicilioId')::uuid); imp text; v_motivo text; hay boolean;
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
  -- La plata que el anterior le adelantó al negocio se la repone quien recibe el paquete.
  with r as (update public.rendiciones set movil_id = m where domicilio_id = any (lista) and estado in ('informada', 'confirmada') and movil_id <> m returning importe) select sum(importe) into v_adelanto from r;
  if v_adelanto > 0 then
    perform privado.avisar(previa.movil_id::text, privado.nombre_movil(m) || ' te repone los ' || privado.pesos(v_adelanto) || ' que le pagaste al negocio por ' || privado.rotulo(lista) || '.');
    perform privado.avisar(m::text, 'Al recibir ' || privado.rotulo(lista) || ', reponle a ' || privado.nombre_movil(previa.movil_id) || ' los ' || privado.pesos(v_adelanto) || ' que le pagó al negocio.', lista[1]);
  end if;
  perform privado.soltar_ofertas(lista, 'quedó con otro móvil.', m);
  perform privado.avisar(m::text, 'Te asignaron ' || privado.rotulo(lista) || '.', lista[1]);
  perform privado.avisar(una.emprendimiento_id::text, privado.rotulo(lista) || ' asignado a ' || privado.nombre_movil(m) || '.', lista[1]);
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
    if c.importe - parte > 0 then perform privado.cargo(d.id, d.emprendimiento_id, 'domicilio', 'destinatario', 'movil', c.importe - parte); end if;
    if parte > 0 then perform privado.cargo(d.id, d.emprendimiento_id, 'domicilio', 'emprendimiento', 'movil', parte); end if;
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

create or replace function privado.c_completar_entrega(x jsonb) returns text language plpgsql set search_path = '' as $$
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
  perform privado.cargo(d.id, d.emprendimiento_id, 'domicilio', case when d.quien_paga = 'emprendimiento' then 'emprendimiento' else 'destinatario' end, 'movil', z.tarifa);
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

create or replace function privado.c_recoger(x jsonb) returns text language plpgsql set search_path = '' as $$
declare una public.domicilios := privado.domicilio_asignado((x ->> 'domicilioId')::uuid); d public.domicilios; lista uuid[]; v_id uuid; total bigint; v bigint; v_compra bigint;
  cobro jsonb := nullif(x -> 'cobro', 'null'); paga boolean := coalesce((x ->> 'pagaProducto')::boolean, false); v_producto bigint; pagado bigint := 0;
begin
  perform privado.exigir(una.estado = 'asignado', 'El domicilio ' || una.codigo || ' cambió de estado. Revisa la información actualizada.');
  perform privado.exigir(una.destino is distinct from 'pendiente', 'Anota primero a dónde va ' || una.codigo || '.');
  select array_agg(y.id order by y.n), sum(privado.cobro_al_recoger(y)) into lista, total from privado.del_envio(una) y where y.estado = 'asignado';
  if total > 0 then
    perform privado.exigir(cobro is not null, 'Cobra ' || privado.pesos(total) || ' a quien entrega el paquete.');
  end if;
  if paga then
    perform privado.exigir(exists (select 1 from unnest(lista) t(v) where privado.saldo_producto(t.v) > 0 and not privado.adelantado(t.v)), 'No hay que pagar nada por el producto.');
    foreach v_id in array lista loop
      perform privado.exigir(not exists (select 1 from public.pagos where domicilio_id = v_id and estado = 'informado'), (privado.domicilio(v_id)).codigo || ' tiene un abono sin confirmar. Pide al negocio que lo confirme antes de pagarle.');
    end loop;
  end if;
  -- La compra se registra una sola vez, aunque el servicio cambie de móvil.
  if una.tipo = 'compra' and not exists (select 1 from public.cargos where domicilio_id = una.id and concepto = 'producto' and not anulado) then
    v_compra := privado.importe(coalesce(x -> 'compra', '0'), 'Lo que costó la compra', 1);
    perform privado.exigir(v_compra <= una.valor_producto, 'La compra supera los ' || privado.pesos(una.valor_producto) || ' autorizados. Llama a quien la pidió.');
    update public.domicilios set valor_producto = v_compra where id = una.id;
    perform privado.cargo(una.id, una.emprendimiento_id, 'producto', 'destinatario', 'movil', v_compra);
  end if;
  foreach v_id in array lista loop
    d := privado.domicilio(v_id);
    v := privado.cobro_al_recoger(d);
    if v > 0 then
      insert into public.pagos (domicilio_id, tipo, importe, medio, receptor, movil_id, referencia, estado, registrado_por, fecha)
        values (d.id, 'recogida', v, cobro ->> 'medio', 'movil', auth.uid(), '', 'verificado', privado.nombre_actor(), privado.ahora());
    end if;
    v_producto := case when paga and not privado.adelantado(d.id) then privado.saldo_producto(d.id) else 0 end;
    if v_producto > 0 then
      insert into public.rendiciones (domicilio_id, movil_id, emprendimiento_id, importe, momento, estado, fecha) values (d.id, auth.uid(), d.emprendimiento_id, v_producto, 'recoger', 'informada', privado.ahora());
      pagado := pagado + v_producto;
    end if;
    perform privado.pasar(d.id, array['asignado'], 'recogido');
    perform privado.evento(d.id, 'Recogido', concat_ws(' · ', case when d.tipo = 'compra' then 'Compra de ' || privado.pesos(d.valor_producto) end, case when v > 0 then 'Pagó ' || privado.pesos(v) || ' al recoger' end, case when v_producto > 0 then 'El móvil le pagó ' || privado.pesos(v_producto) || ' al negocio' end));
  end loop;
  perform privado.avisar(una.emprendimiento_id::text, privado.rotulo(lista) || ' fue recogido y va en camino.' || case when pagado > 0 then ' ' || privado.nombre_movil(auth.uid()) || ' dice que te pagó ' || privado.pesos(pagado) || ': confírmalo.' else '' end, lista[1]);
  return null;
end $$;

create or replace function privado.c_entregar(x jsonb) returns text language plpgsql set search_path = '' as $$
declare d public.domicilios := privado.domicilio_asignado((x ->> 'domicilioId')::uuid); saldo bigint; total bigint := 0; falta bigint; r jsonb; v bigint; v_negocio bigint := 0; v_pago uuid;
  v_nota text := privado.limpio(left(x ->> 'nota', 500));
begin
  perform privado.exigir(d.estado = 'recogido', 'El domicilio ' || d.codigo || ' debe estar recogido para entregarlo.');
  perform privado.exigir_prueba(d, x -> 'prueba');
  perform privado.exigir(jsonb_array_length(x -> 'recaudos') <= 10, 'Son demasiados recaudos para una entrega.');
  saldo := privado.saldo_destinatario(d.id);
  for r in select * from jsonb_array_elements(x -> 'recaudos') loop
    v := privado.importe(r -> 'importe', 'Cada recaudo', 1);
    total := total + v;
    if r ->> 'medio' = 'efectivo' then perform privado.exigir(r ->> 'receptor' = 'movil', 'El efectivo lo recibe el móvil.');
    else
      perform privado.exigir(r ->> 'receptor' in ('movil', 'emprendimiento'), 'Indica quién recibió la transferencia.');
      if r ->> 'receptor' = 'emprendimiento' then
        perform privado.texto(r ->> 'referencia', 'La referencia de la transferencia');
        v_negocio := v_negocio + v;
      end if;
    end if;
  end loop;
  perform privado.exigir(v_negocio = 0 or not privado.adelantado(d.id), 'Ya le pagaste el producto al negocio: la transferencia debe llegarte a ti.');
  perform privado.exigir(v_negocio <= privado.saldo_producto(d.id), 'Al negocio solo le transfieren el producto: ' || privado.pesos(privado.saldo_producto(d.id)) || '. El domicilio te lo pagan a ti.');
  perform privado.exigir(total <= saldo, 'El recaudo de ' || privado.pesos(total) || ' supera el saldo de ' || privado.pesos(saldo) || '.');
  falta := saldo - total;
  perform privado.exigir(falta = 0 or v_nota <> '', 'Faltan ' || privado.pesos(falta) || ' por recaudar. Explica el motivo para continuar.');
  for r in select * from jsonb_array_elements(x -> 'recaudos') loop
    insert into public.pagos (domicilio_id, tipo, importe, medio, receptor, movil_id, referencia, estado, registrado_por, fecha)
      values (d.id, 'recaudo', (r ->> 'importe')::bigint, r ->> 'medio', r ->> 'receptor', auth.uid(), privado.limpio(r ->> 'referencia'), 'informado', privado.nombre_actor(), privado.ahora())
      returning id into v_pago;
    if r ->> 'receptor' = 'movil' then perform privado.aplicar_pago(v_pago);
    else perform privado.avisar(d.emprendimiento_id::text, 'Confirma si te llegaron ' || privado.pesos((r ->> 'importe')::bigint) || ' por ' || case r ->> 'medio' when 'nequi' then 'Nequi' when 'daviplata' then 'Daviplata' else 'transferencia' end || ' de ' || d.codigo || '.', d.id); end if;
  end loop;
  insert into public.pruebas values (d.id, 'entrega', x #>> '{prueba,tipo}', x #>> '{prueba,valor}');
  perform privado.pasar(d.id, array['recogido'], 'entregado');
  perform privado.cerrar(d.id);
  perform privado.evento(d.id, 'Entregado', concat_ws(' · ', case when total > 0 then 'Recaudo ' || privado.pesos(total) else 'Sin recaudo' end,
    nullif(case when falta > 0 then 'Faltaron ' || privado.pesos(falta) || ': ' || v_nota else v_nota end, '')), falta > 0);
  perform privado.avisar(d.emprendimiento_id::text, d.codigo || ' fue entregado.', d.id);
  perform privado.avisar('central', d.codigo || case when falta > 0 then ' entregado con faltante de ' || privado.pesos(falta) || '.' else ' entregado.' end, d.id);
  return null;
end $$;

create or replace function privado.c_resolver_novedad(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.central('despacho'); d public.domicilios := privado.domicilio((x ->> 'domicilioId')::uuid); nov public.novedades; v_movil text; v_decision text := x ->> 'decision';
  v_nota text := privado.limpio(x ->> 'nota'); v bigint;
begin
  perform privado.exigir(d.estado = 'novedad', 'El domicilio ' || d.codigo || ' no tiene una novedad abierta.');
  perform privado.exigir(v_decision in ('reintentar', 'devolver', 'cancelar'), 'La decisión no es válida.');
  select * into nov from public.novedades where domicilio_id = d.id order by n desc limit 1;
  v_movil := (privado.vigente(d.id)).movil_id::text;
  update public.novedades set decision = v_decision, resuelta = privado.ahora(), resuelta_por = u.id, nota = v_nota where id = nov.id;
  if v_decision = 'reintentar' then
    perform privado.pasar(d.id, array['novedad'], nov.estado_previo);
    perform privado.evento(d.id, 'Nuevo intento autorizado', v_nota);
    perform privado.avisar(v_movil, d.codigo || ': la central autorizó un nuevo intento.', d.id);
    return null;
  end if;
  v := privado.importe(x -> 'importe', 'El valor a cobrar');
  perform privado.texto(v_nota, 'La nota');
  if v_decision = 'cancelar' then
    perform privado.exigir(nov.estado_previo = 'asignado', 'El producto ya fue recogido: autoriza la devolución.');
    perform privado.pasar(d.id, array['novedad'], 'cancelado');
    update public.cargos set anulado = true where domicilio_id = d.id;
    perform privado.cobrar_para_movil(d, 'cancelacion', v);
    perform privado.cerrar(d.id);
    perform privado.evento(d.id, 'Cancelado', v_nota);
    perform privado.avisar(v_movil, d.codigo || ' fue cancelado.' || case when v > 0 then ' Cóbrale ' || privado.pesos(v) || ' a ' || privado.nombre_negocio(d.emprendimiento_id) || '.' else '' end);
    perform privado.avisar(d.emprendimiento_id::text, d.codigo || ' fue cancelado por la central.' || case when v > 0 then ' Págale ' || privado.pesos(v) || ' a ' || privado.nombre_movil(v_movil::uuid) || '.' else '' end, d.id);
    return null;
  end if;
  perform privado.exigir(nov.estado_previo = 'recogido', 'El producto no se ha recogido: no hay nada que devolver.');
  perform privado.pasar(d.id, array['novedad'], 'devolucion_en_curso');
  update public.domicilios set devolucion_importe = v where id = d.id;
  perform privado.evento(d.id, 'Devolución autorizada', privado.pesos(v) || ' a cargo del emprendimiento · ' || v_nota);
  perform privado.avisar(v_movil, d.codigo || ': devuelve el producto al emprendimiento.', d.id);
  perform privado.avisar(d.emprendimiento_id::text, d.codigo || ' será devuelto. Costo: ' || privado.pesos(v) || '.', d.id);
  return null;
end $$;

create or replace function privado.c_confirmar_devolucion(x jsonb) returns text language plpgsql set search_path = '' as $$
declare d public.domicilios := privado.domicilio_asignado((x ->> 'domicilioId')::uuid); repuesto bigint;
begin
  perform privado.exigir(d.estado = 'devolucion_en_curso', 'El domicilio ' || d.codigo || ' no tiene una devolución en curso.');
  perform privado.exigir(x #>> '{prueba,tipo}' <> 'codigo', 'La devolución requiere foto o firma de quien recibe.');
  perform privado.exigir_prueba(d, x -> 'prueba');
  insert into public.pruebas values (d.id, 'devolucion', x #>> '{prueba,tipo}', x #>> '{prueba,valor}');
  repuesto := privado.rendido(d.id);
  update public.rendiciones set estado = 'devuelta' where domicilio_id = d.id and estado in ('informada', 'confirmada');
  perform privado.pasar(d.id, array['devolucion_en_curso'], 'devuelto');
  update public.cargos set anulado = true where domicilio_id = d.id;
  perform privado.cobrar_para_movil(d, 'devolucion', d.devolucion_importe);
  perform privado.cerrar(d.id);
  perform privado.evento(d.id, 'Devuelto al emprendimiento', case when repuesto > 0 then 'El negocio repuso ' || privado.pesos(repuesto) || ' al móvil' else '' end);
  perform privado.avisar(d.emprendimiento_id::text, d.codigo || ': el producto fue devuelto.', d.id);
  perform privado.avisar('central', d.codigo || ': devolución terminada.', d.id);
  return null;
end $$;

create or replace function privado.c_cancelar(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.actor(); es_central boolean := u.rol = 'central'; d public.domicilios; v_motivo text; v bigint; v_movil text;
begin
  if es_central then perform privado.central('despacho'); d := privado.domicilio((x ->> 'domicilioId')::uuid);
  else d := privado.domicilio_propio((x ->> 'domicilioId')::uuid); end if;
  v_motivo := privado.texto(x ->> 'motivo', 'El motivo');
  v := privado.importe(x -> 'importe', 'El valor a cobrar');
  if not es_central then
    perform privado.exigir(d.estado <> 'asignado', 'Ya hay un móvil asignado: pide la cancelación a la central.');
    perform privado.exigir(v = 0, 'Solo la central puede fijar un cobro por cancelación.');
  end if;
  perform privado.exigir(d.estado not in ('recogido', 'novedad', 'devolucion_en_curso'), 'El producto ya está con el móvil: gestiona una novedad.');
  v_movil := (privado.vigente(d.id)).movil_id::text;
  perform privado.exigir(v = 0 or v_movil is not null, 'Solo se cobra la cancelación cuando ya iba un domiciliario.');
  perform privado.pasar(d.id, array['solicitado', 'cotizado', 'aceptado', 'rechazado', 'asignado'], 'cancelado');
  update public.cargos set anulado = true where domicilio_id = d.id;
  perform privado.cobrar_para_movil(d, 'cancelacion', v);
  perform privado.cerrar(d.id);
  perform privado.evento(d.id, 'Cancelado', v_motivo);
  if v_movil is not null then perform privado.avisar(v_movil, d.codigo || ' fue cancelado.' || case when v > 0 then ' Cóbrale ' || privado.pesos(v) || ' a ' || privado.nombre_negocio(d.emprendimiento_id) || '.' else '' end); end if;
  perform privado.avisar(case when es_central then d.emprendimiento_id::text else 'central' end, d.codigo || ' fue cancelado: ' || v_motivo || case when v > 0 then '. Págale ' || privado.pesos(v) || ' a ' || privado.nombre_movil(v_movil::uuid) || '.' else '' end, d.id);
  return null;
end $$;

create or replace function privado.c_registrar_pago(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.actor(); d public.domicilios; p public.pagos; v_importe bigint := privado.importe(x -> 'importe', 'El pago', 1);
  posterior boolean; v_ref text := privado.limpio(x ->> 'referencia');
begin
  d := case when u.rol = 'central' then privado.domicilio((x ->> 'domicilioId')::uuid) else privado.domicilio_propio((x ->> 'domicilioId')::uuid) end;
  perform privado.exigir(d.estado not in ('cancelado', 'devuelto'), 'El servicio está cerrado y no admite pagos.');
  posterior := d.estado = 'entregado';
  if u.rol = 'central' then perform privado.exigir(privado.permiso(u, 'caja') or privado.permiso(u, 'despacho'), 'Tu perfil no tiene permiso para esta acción.'); end if;
  perform privado.exigir(x ->> 'receptor' in ('movil', 'emprendimiento'), 'Indica quién recibió el pago.');
  -- El negocio anota lo que le llega a él; lo demás lo registra caja.
  if posterior then
    if u.rol = 'central' or x ->> 'receptor' <> 'emprendimiento' then perform privado.central('caja'); end if;
  else perform privado.exigir(x ->> 'receptor' = 'emprendimiento', 'Antes de la entrega solo se registran abonos recibidos por el emprendimiento.'); end if;
  perform privado.exigir(x ->> 'receptor' <> 'emprendimiento' or not privado.adelantado(d.id), 'El móvil ya le pagó al negocio el producto de ' || d.codigo || ': ese dinero le corresponde al móvil.');
  if x ->> 'medio' <> 'efectivo' then perform privado.texto(v_ref, 'La referencia del pago'); end if;
  perform privado.exigir(v_ref = '' or not exists (select 1 from public.pagos where domicilio_id = d.id and medio = x ->> 'medio' and referencia = v_ref and estado <> 'rechazado'),
    'Ya existe un pago con esa referencia para este domicilio.');
  insert into public.pagos (domicilio_id, tipo, importe, medio, receptor, movil_id, referencia, estado, registrado_por, fecha)
    values (d.id, case when posterior then 'posterior' else 'abono' end, v_importe, x ->> 'medio', x ->> 'receptor', case when x ->> 'receptor' = 'movil' then privado.ultimo_movil(d.id) end, v_ref, 'informado', privado.nombre_actor(), privado.ahora())
    returning * into p;
  if (x ->> 'confirmado')::boolean then perform privado.aplicar_pago(p.id); p.estado := 'verificado'; end if;
  perform privado.evento(d.id, case when posterior then 'Pago posterior' else 'Abono' end, privado.pesos(p.importe) || ' · ' || p.medio || ' · ' || p.estado);
  return p.id::text;
end $$;

create or replace function privado.c_revisar_pago(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.actor(); p public.pagos; d public.domicilios; ok boolean := (x ->> 'verificar')::boolean; v text;
begin
  select * into p from public.pagos where id = (x ->> 'pagoId')::uuid;
  perform privado.exigir(p.id is not null, 'El pago no existe.');
  if u.rol = 'central' then perform privado.central('caja'); d := privado.domicilio(p.domicilio_id);
  else
    d := privado.domicilio_propio(p.domicilio_id);
    -- El negocio confirma lo que le llega a él.
    perform privado.exigir(p.receptor = 'emprendimiento', 'Este pago lo verifica la central.');
  end if;
  perform privado.exigir(p.estado = 'informado', 'El pago ya fue revisado.');
  if ok then
    perform privado.exigir(d.estado not in ('cancelado', 'devuelto'), 'El servicio está cerrado y no admite pagos.');
    perform privado.aplicar_pago(p.id);
  else update public.pagos set estado = 'rechazado' where id = p.id; end if;
  v := case when ok then 'verificado' else 'rechazado' end;
  perform privado.evento(d.id, 'Pago ' || v, privado.pesos(p.importe) || ' · ' || p.medio || ' ' || p.referencia);
  perform privado.auditar('Pago', d.codigo || ': ' || privado.pesos(p.importe) || ' ' || p.medio || ' ' || v);
  perform privado.avisar(d.emprendimiento_id::text, d.codigo || ': pago de ' || privado.pesos(p.importe) || ' ' || v || '.', d.id);
  return null;
end $$;

-- El producto va del móvil al negocio, sin pasar por la central.
create function privado.c_pagar_al_negocio(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('movil'); e uuid := (x ->> 'emprendimientoId')::uuid; total bigint;
begin
  select coalesce(sum(r.importe), 0) into total from privado.por_rendir(u.id) r where r.emprendimiento_id = e;
  perform privado.exigir(total > 0, 'No tienes plata por entregar a ese negocio.');
  perform privado.exigir(total = (x ->> 'esperado')::bigint, 'El total cambió. Revísalo antes de confirmar.');
  insert into public.rendiciones (domicilio_id, movil_id, emprendimiento_id, importe, momento, estado, fecha)
    select r.domicilio_id, u.id, e, r.importe, 'despues', 'informada', privado.ahora() from privado.por_rendir(u.id) r where r.emprendimiento_id = e order by r.n;
  perform privado.avisar(e::text, privado.nombre_movil(u.id) || ' dice que te entregó ' || privado.pesos(total) || ': confírmalo.');
  return null;
end $$;
create function privado.c_revisar_rendicion(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('emprendimiento'); r public.rendiciones; v_id text; ok boolean := coalesce((x ->> 'confirmar')::boolean, false); v_codigo text; negocio text := privado.nombre_negocio(u.id);
begin
  perform privado.exigir(jsonb_array_length(x -> 'rendicionIds') between 1 and 200, 'Elige qué confirmar.');
  for v_id in select t.v from jsonb_array_elements_text(x -> 'rendicionIds') with ordinality t(v, i) order by t.i loop
    select * into r from public.rendiciones where id = v_id::uuid and emprendimiento_id = u.id;
    perform privado.exigir(r.id is not null, 'Ese dinero no existe.');
    perform privado.exigir(r.estado = 'informada', 'Ese dinero ya fue revisado.');
    update public.rendiciones set estado = case when ok then 'confirmada' else 'rechazada' end where id = r.id;
    v_codigo := (privado.domicilio(r.domicilio_id)).codigo;
    perform privado.evento(r.domicilio_id, case when ok then 'Producto pagado al negocio' else 'El negocio no recibió el dinero' end, privado.pesos(r.importe) || ' de ' || privado.nombre_movil(r.movil_id), not ok);
    perform privado.avisar(r.movil_id::text, negocio || case when ok then ' confirmó los ' else ' dice que no recibió los ' end || privado.pesos(r.importe) || ' de ' || v_codigo || '.');
    if not ok then perform privado.avisar('central', negocio || ' dice que no recibió los ' || privado.pesos(r.importe) || ' de ' || v_codigo || ' que llevaba ' || privado.nombre_movil(r.movil_id) || '.', r.domicilio_id); end if;
  end loop;
  return null;
end $$;

-- --------------------------------------------------------------- Cuota diaria
-- La maneja cualquier persona de la central.
create function privado.c_fijar_cuota(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('central'); v bigint := privado.importe(x -> 'importe', 'La cuota');
begin
  perform privado.auditar('Cuota', 'Cuota diaria: de ' || privado.pesos((select cuota_diaria from public.configuracion)) || ' a ' || privado.pesos(v));
  update public.configuracion set cuota_diaria = v where unica;
  return null;
end $$;
create function privado.c_pagar_cuota(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('movil'); v bigint := (select cuota_diaria from public.configuracion); v_ref text := privado.limpio(x ->> 'referencia'); v_id uuid;
begin
  perform privado.exigir(v > 0, 'Hoy no se cobra cuota.');
  perform privado.exigir(not exists (select 1 from public.cuotas where movil_id = u.id and dia = privado.dia() and estado = 'pagada'), 'La cuota de hoy ya está pagada.');
  perform privado.exigir(not exists (select 1 from public.cuotas where movil_id = u.id and dia = privado.dia() and estado = 'informada'), 'Ya informaste el pago de hoy. La central lo está revisando.');
  if x ->> 'medio' <> 'efectivo' then perform privado.texto(v_ref, 'La referencia'); end if;
  insert into public.cuotas (movil_id, dia, importe, medio, referencia, estado, registrado_por, fecha)
    values (u.id, privado.dia(), v, x ->> 'medio', left(v_ref, 500), 'informada', privado.nombre_actor(), privado.ahora()) returning id into v_id;
  perform privado.avisar('central', privado.nombre_movil(u.id) || ' informa que pagó la cuota de hoy: ' || privado.pesos(v) || '.');
  return v_id::text;
end $$;
create function privado.c_revisar_cuota(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('central'); c public.cuotas; ok boolean := coalesce((x ->> 'verificar')::boolean, false);
begin
  select * into c from public.cuotas where id = (x ->> 'cuotaId')::uuid;
  perform privado.exigir(c.id is not null, 'El pago no existe.');
  perform privado.exigir(c.estado = 'informada', 'El pago ya fue revisado.');
  update public.cuotas set estado = case when ok then 'pagada' else 'rechazada' end where id = c.id;
  perform privado.auditar('Cuota', privado.nombre_movil(c.movil_id) || ': ' || privado.pesos(c.importe) || ' del ' || c.dia || case when ok then ' verificada' else ' rechazada' end);
  perform privado.avisar(c.movil_id::text, case when ok then 'La central confirmó tu cuota. Ya puedes recibir solicitudes.' else 'La central no encontró tu pago de ' || privado.pesos(c.importe) || '. Revísalo o llama.' end);
  return null;
end $$;
create function privado.c_habilitar_movil(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('central'); m uuid := (x ->> 'movilId')::uuid; como text := x ->> 'como'; nombre text; v bigint; hoy date := privado.dia();
begin
  perform privado.existe_contraparte('movil', m);
  perform privado.exigir(como in ('pagada', 'sin_pago', 'quitar'), 'La decisión no es válida.');
  nombre := privado.nombre_movil(m);
  if como = 'quitar' then
    perform privado.exigir(exists (select 1 from public.cuotas where movil_id = m and dia = hoy and estado in ('pagada', 'habilitada')), nombre || ' no tiene acceso hoy.');
    update public.cuotas set estado = 'rechazada' where movil_id = m and dia = hoy and estado <> 'informada';
    -- Sigue con lo que lleva, pero no recibe nada nuevo.
    if not privado.con_acceso(m) then
      update public.moviles set disponible = false where id = m;
      delete from public.ofertas where movil_id = m;
    end if;
    perform privado.auditar('Cuota', nombre || ': acceso de hoy retirado');
    perform privado.avisar(m::text, 'La central retiró tu acceso de hoy. Llama si es un error.');
    return null;
  end if;
  v := case when como = 'pagada' then (select cuota_diaria from public.configuracion) else 0 end;
  perform privado.exigir(como = 'sin_pago' or v > 0, 'Primero fija el valor de la cuota.');
  perform privado.exigir(not exists (select 1 from public.cuotas where movil_id = m and dia = hoy and estado = 'pagada'), nombre || ' ya pagó hoy.');
  perform privado.exigir(como = 'pagada' or not exists (select 1 from public.cuotas where movil_id = m and dia = hoy and estado = 'habilitada'), nombre || ' ya está habilitado hoy.');
  -- Un pago informado y otro recibido en persona son el mismo: no se suman.
  if como = 'pagada' then update public.cuotas set estado = 'rechazada' where movil_id = m and dia = hoy and estado = 'informada'; end if;
  insert into public.cuotas (movil_id, dia, importe, medio, referencia, estado, registrado_por, fecha)
    values (m, hoy, v, x ->> 'medio', '', case when como = 'pagada' then 'pagada' else 'habilitada' end, privado.nombre_actor(), privado.ahora());
  perform privado.auditar('Cuota', nombre || ': ' || case when como = 'pagada' then privado.pesos(v) || ' del ' || hoy || ' recibida' else 'habilitado sin pago el ' || hoy end);
  perform privado.avisar(m::text, case when como = 'pagada' then 'La central recibió tu cuota de hoy. Ya puedes recibir solicitudes.' else 'La central te habilitó por hoy. Ya puedes recibir solicitudes.' end);
  return null;
end $$;

-- ------------------------------------------------------------------- Lectura

create or replace function privado.ofertables(u public.usuarios) returns jsonb language sql stable set search_path = '' as $$
  with e as (
    select d.*, privado.juntas(d) as lista, privado.es_invitado(d.emprendimiento_id) as particular,
      coalesce((select z.nombre from public.zonas z where z.id = privado.zona_de(d.recogida_lat, d.recogida_lng)), 'Sin zona') as de
    from public.domicilios d where u.rol = 'movil' and d.estado = 'aceptado' and privado.con_acceso(u.id)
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
      'cobra', (select nullif(sum(privado.saldo_producto(t.v)), 0) from unnest(f.lista) t(v)),
      'distanciaKm', floor(privado.distancia_km(f.rlat, f.rlng, privado.sector(f.entrega_lat), privado.sector(f.entrega_lng)) * 10 + 0.5) / 10,
      'tarifa', coalesce((select sum((select c.importe from public.cotizaciones c where c.domicilio_id = t.v order by c.version desc limit 1)) from unnest(f.lista) t(v)), 0),
      'ofertado', exists (select 1 from public.ofertas o where o.domicilio_id = f.id and o.movil_id = u.id)))
      || jsonb_build_object('aRecogidaKm', (select round(privado.distancia_km(b.lat, b.lng, f.rlat, f.rlng)::numeric, 1) from public.ubicaciones b where b.movil_id = u.id)) order by f.n), '[]')
    from f
$$;

create or replace function privado.leer() returns jsonb language plpgsql stable set search_path = '' as $$
declare u public.usuarios; v uuid[]; r jsonb; ok boolean; central boolean; pos jsonb;
begin
  select * into u from public.usuarios where id = auth.uid();
  ok := coalesce(u.estado = 'aprobada', false);
  central := ok and u.rol = 'central';
  r := jsonb_build_object('ahora', privado.ms(privado.ahora()), 'version', 2, 'consecutivo', jsonb_build_object('domicilio', 0, 'liquidacion', 0, 'movil', 0), 'procesados', '{}'::jsonb,
    'configuracion', (select jsonb_build_object('limitePorMovil', limite_por_movil, 'vigenciaCotizacionMin', vigencia_cotizacion_min, 'vigenciaEnlaceHoras', vigencia_enlace_horas, 'abre', abre, 'cierra', cierra, 'cuotaDiaria', cuota_diaria) from public.configuracion),
    'zonas', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'nombre', z.nombre, 'lat', z.lat, 'lng', z.lng, 'radioKm', z.radio_km, 'tarifa', case when ok then z.tarifa else 0 end, 'activa', z.activa) order by z.n), '[]')
      from public.zonas z where ok or z.activa));
  if not ok then
    -- Sin sesión, o con la cuenta sin aprobar: solo las zonas y los datos propios.
    return r || jsonb_build_object('usuarios', case when u.id is null then '[]' else jsonb_build_array(privado.j_usuario(u)) end,
      'moviles', (select coalesce(jsonb_agg(privado.j_movil(m, true)), '[]') from public.moviles m where m.id = u.id),
      'emprendimientos', (select coalesce(jsonb_agg(privado.j_emprendimiento(e, true)), '[]') from public.emprendimientos e where e.id = u.id),
      'domicilios', '[]'::jsonb, 'ofertas', '[]'::jsonb, 'asignaciones', '[]'::jsonb, 'eventos', '[]'::jsonb, 'cargos', '[]'::jsonb, 'pagos', '[]'::jsonb, 'entregas', '[]'::jsonb,
      'movimientos', '[]'::jsonb, 'liquidaciones', '[]'::jsonb, 'cuotas', '[]'::jsonb, 'rendiciones', '[]'::jsonb, 'notificaciones', '[]'::jsonb, 'auditoria', '[]'::jsonb, 'alcance', jsonb_build_object('ofertables', '[]'::jsonb, 'historial', '[]'::jsonb, 'porRendir', '[]'::jsonb));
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
      from public.cargos c where c.domicilio_id = any (v) and c.acreedor <> 'central'),
    'pagos', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', p.id, 'domicilioId', p.domicilio_id, 'tipo', p.tipo, 'importe', p.importe, 'medio', p.medio, 'receptor', p.receptor, 'movilId', p.movil_id,
        'referencia', case when u.rol = 'movil' then '' else p.referencia end, 'estado', p.estado, 'registradoPor', p.registrado_por, 'fecha', privado.ms(p.fecha),
        'aplicaciones', (select coalesce(jsonb_agg(jsonb_build_object('cargoId', a.cargo_id, 'importe', a.importe) order by a.n), '[]') from public.aplicaciones a where a.pago_id = p.id))) order by p.n), '[]')
      from public.pagos p where p.domicilio_id = any (v)),
    'cuotas', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'movilId', c.movil_id, 'dia', c.dia, 'importe', c.importe, 'medio', c.medio, 'referencia', c.referencia, 'estado', c.estado,
        'registradoPor', c.registrado_por, 'fecha', privado.ms(c.fecha)) order by c.n), '[]')
      from public.cuotas c where (central or c.movil_id = u.id) and c.fecha > privado.ventana()),
    'rendiciones', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'domicilioId', q.domicilio_id, 'codigo', (select d.codigo from public.domicilios d where d.id = q.domicilio_id), 'movilId', q.movil_id,
        'emprendimientoId', q.emprendimiento_id, 'importe', q.importe, 'momento', q.momento, 'estado', q.estado, 'fecha', privado.ms(q.fecha)) order by q.n), '[]')
      from public.rendiciones q where (central or q.movil_id = u.id or q.emprendimiento_id = u.id) and (q.domicilio_id = any (v) or q.estado = 'informada' or q.fecha > privado.ventana())),
    -- Estas tres listas solo las usan las versiones anteriores de la aplicación.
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
          'cerrada', privado.ms(a.cerrada), 'recaudado', (select coalesce(sum(p.importe), 0) from public.pagos p where p.domicilio_id = d.id and p.movil_id = u.id and p.estado <> 'rechazado'),
          -- Lo que le quedó: el domicilio que le pagaron, o la devolución.
          'ganado', case when d.estado = 'devuelto' then case when privado.ultima_asignacion(d.id) = a.id then d.devolucion_importe else 0 end
            else (select coalesce(sum(case when p.tipo = 'recogida' then p.importe else (select coalesce(sum(y.importe), 0) from public.aplicaciones y join public.cargos g on g.id = y.cargo_id where y.pago_id = p.id and g.concepto = 'domicilio') end), 0)
              from public.pagos p where p.domicilio_id = d.id and p.movil_id = u.id and p.receptor = 'movil' and p.estado = 'verificado') end) order by a.cerrada desc, a.n), '[]')
        from public.asignaciones a join public.domicilios d on d.id = a.domicilio_id where u.rol = 'movil' and a.movil_id = u.id and a.cerrada > privado.ventana()),
      'porRendir', (select coalesce(jsonb_agg(jsonb_build_object('domicilioId', r.domicilio_id, 'codigo', r.codigo, 'emprendimientoId', r.emprendimiento_id, 'negocio', e.nombre, 'telefono', y.telefono, 'direccion', e.direccion, 'importe', r.importe) order by r.n), '[]')
        from privado.por_rendir(case when u.rol = 'movil' then u.id end) r join public.emprendimientos e on e.id = r.emprendimiento_id join public.usuarios y on y.id = e.id)));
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
    when 'pagarAlNegocio' then return privado.c_pagar_al_negocio(x);
    when 'revisarRendicion' then return privado.c_revisar_rendicion(x);
    when 'pagarCuota' then return privado.c_pagar_cuota(x);
    when 'revisarCuota' then return privado.c_revisar_cuota(x);
    when 'habilitarMovil' then return privado.c_habilitar_movil(x);
    when 'fijarCuota' then return privado.c_fijar_cuota(x);
    when 'guardarZona' then return privado.c_guardar_zona(x);
    when 'guardarConfiguracion' then return privado.c_guardar_configuracion(x);
    when 'enviarNota' then return privado.c_enviar_nota(x);
    when 'oirNota' then return privado.c_oir_nota(x);
    when 'marcarLeidas' then return privado.c_marcar_leidas();
    else perform privado.exigir(false, 'La acción no existe.');
  end case;
  return null;
end $$;

drop function privado.c_informar_entrega_dinero(jsonb), privado.c_revisar_entrega_dinero(jsonb), privado.c_registrar_ajuste(jsonb), privado.c_liquidar(jsonb), privado.c_guardar_acuerdo(jsonb), privado.c_cobrar_mensualidad(jsonb),
  privado.cobrar(uuid, text, text, bigint, uuid, text), privado.movimiento(text, uuid, text, bigint, uuid);

revoke execute on all functions in schema privado from public;

-- Solicitudes para los domiciliarios: de dónde a dónde antes de ofrecerse, y aviso a quien no quedó.

/* Quien se ofreció y no lo lleva se entera: no debe quedarse esperando. */
create function privado.soltar_ofertas(d uuid, texto text, menos uuid default null) returns void language plpgsql set search_path = '' as $$
begin
  perform privado.avisar(o.movil_id::text, (select codigo from public.domicilios where id = d) || ' ' || texto)
    from (select movil_id from public.ofertas where domicilio_id = d and movil_id is distinct from menos order by n) o;
  delete from public.ofertas where domicilio_id = d;
end $$;
revoke execute on function privado.soltar_ofertas(uuid, text, uuid) from public;

create or replace function privado.cerrar(d uuid) returns void language sql set search_path = '' as $$
  update public.asignaciones set cerrada = privado.ahora() where domicilio_id = d and cerrada is null;
  select privado.soltar_ofertas(d, 'ya no está disponible.');
  update public.domicilios set cerrado = privado.ahora() where id = d;
  -- El enlace deja de servir poco después de terminar el servicio.
  update public.enlaces set vence = least(vence, privado.ahora() + interval '2 hours') where domicilio_id = d;
$$;
create or replace function privado.c_cotizar(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.central('despacho'); v_importe bigint := privado.importe(x -> 'importe', 'La cotización', 1);
  d public.domicilios := privado.domicilio((x ->> 'domicilioId')::uuid); v int;
begin
  -- RO03: cambiar el precio tras la aceptación exige una nueva autorización.
  if d.estado = 'aceptado' then update public.cargos set anulado = true where domicilio_id = d.id and concepto = 'domicilio'; end if;
  perform privado.pasar(d.id, array['solicitado', 'cotizado', 'rechazado', 'aceptado'], 'cotizado');
  perform privado.soltar_ofertas(d.id, 'ya no está disponible.');
  select count(*) + 1 into v from public.cotizaciones where domicilio_id = d.id;
  insert into public.cotizaciones (domicilio_id, version, importe, creada, autor_id, vence)
    values (d.id, v, v_importe, privado.ahora(), u.id, privado.ahora() + (select vigencia_cotizacion_min from public.configuracion) * interval '1 minute');
  perform privado.evento(d.id, 'Cotizado', privado.pesos(v_importe) || ' · versión ' || v);
  perform privado.auditar('Precio', d.codigo || ': cotización v' || v || ' por ' || privado.pesos(v_importe));
  perform privado.avisar(d.emprendimiento_id::text, d.codigo || ' cotizado en ' || privado.pesos(v_importe) || '. Acéptalo o recházalo.', d.id);
  return null;
end $$;
create or replace function privado.c_asignar(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.central('despacho'); d public.domicilios := privado.domicilio((x ->> 'domicilioId')::uuid); m uuid := (x ->> 'movilId')::uuid;
  previa public.asignaciones := privado.vigente((x ->> 'domicilioId')::uuid); imp text; v_motivo text; hay boolean;
begin
  hay := previa.id is not null;
  -- Dos operadores que asignan a la vez: solo gana el primero.
  perform privado.exigir(previa.id::text is not distinct from x ->> 'asignacionPrevia', 'Otra persona ya cambió la asignación de ' || d.codigo || '.');
  perform privado.exigir(previa.movil_id is distinct from m, 'El servicio ya está asignado a ese móvil.');
  perform privado.existe_contraparte('movil', m);
  imp := privado.impedimento(m);
  perform privado.exigir(imp is null, privado.nombre_movil(m) || ' no puede recibir el servicio: ' || lower(imp) || '.');
  if hay then
    v_motivo := privado.texto(x ->> 'motivo', 'El motivo de la reasignación');
    update public.asignaciones set cerrada = privado.ahora() where id = previa.id;
    perform privado.avisar(previa.movil_id::text, d.codigo || ' fue reasignado a otro móvil.');
  end if;
  -- Una devolución sigue siendo devolución aunque cambie de móvil.
  if d.estado <> 'devolucion_en_curso' then
    perform privado.pasar(d.id, case when hay then array['asignado', 'recogido'] else array['aceptado'] end, 'asignado');
  end if;
  insert into public.asignaciones (domicilio_id, movil_id, fecha) values (d.id, m, privado.ahora());
  perform privado.soltar_ofertas(d.id, 'quedó con otro móvil.', m);
  perform privado.evento(d.id, case when hay then 'Reasignado' else 'Asignado' end, privado.nombre_movil(m) || coalesce(' · ' || v_motivo, ''));
  perform privado.auditar('Asignación', d.codigo || ' → ' || privado.nombre_movil(m) || case when hay then ' (antes ' || privado.nombre_movil(previa.movil_id) || ': ' || v_motivo || ')' else '' end);
  perform privado.avisar(m::text, 'Te asignaron ' || d.codigo || '.', d.id);
  perform privado.avisar(d.emprendimiento_id::text, d.codigo || ' asignado a ' || privado.nombre_movil(m) || '.', d.id);
  return null;
end $$;

/* Centro de una cuadrícula de unos 550 m. */
create function privado.sector(v float8) returns float8 language sql immutable set search_path = '' as $$ select floor(v * 200 + 0.5) / 200 $$;
revoke execute on function privado.sector(float8) from public;

/* Antes de asignarse, el móvil ve el negocio con su dirección y solo el sector de la entrega (RF09, RO11).
   La distancia se mide hasta el sector: la exacta permitiría deducir la dirección del cliente. */
create or replace function privado.ofertables(u public.usuarios) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'codigo', d.codigo,
      'zona', coalesce((select z.nombre from public.zonas z where z.id = privado.zona_de(d.recogida_lat, d.recogida_lng)), 'Sin zona') || ' → ' || (select z.nombre from public.zonas z where z.id = d.zona_id),
      'negocio', (select e.nombre from public.emprendimientos e where e.id = d.emprendimiento_id),
      'recogida', jsonb_build_object('direccion', d.recogida_direccion, 'lat', d.recogida_lat, 'lng', d.recogida_lng),
      'destino', jsonb_build_object('zona', (select z.nombre from public.zonas z where z.id = d.zona_id), 'lat', privado.sector(d.entrega_lat), 'lng', privado.sector(d.entrega_lng)),
      'distanciaKm', floor(privado.distancia_km(d.recogida_lat, d.recogida_lng, privado.sector(d.entrega_lat), privado.sector(d.entrega_lng)) * 10 + 0.5) / 10,
      'aRecogidaKm', (select round(privado.distancia_km(b.lat, b.lng, d.recogida_lat, d.recogida_lng)::numeric, 1) from public.ubicaciones b where b.movil_id = u.id),
      'tarifa', (select c.importe from public.cotizaciones c where c.domicilio_id = d.id order by c.version desc limit 1),
      'ofertado', exists (select 1 from public.ofertas o where o.domicilio_id = d.id and o.movil_id = u.id)) order by d.n), '[]')
    from public.domicilios d where u.rol = 'movil' and d.estado = 'aceptado'
$$;

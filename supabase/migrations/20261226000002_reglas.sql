-- DOMI: reglas de negocio. Traducción de src/dominio/motor.ts; pruebas/servidor.test.ts
-- comprueba que ambos motores den siempre el mismo resultado y los mismos mensajes.

-- ------------------------------------------------------------------ Utilidades
create function privado.ahora() returns timestamptz language sql stable set search_path = '' as
$$ select date_trunc('milliseconds', now()) $$;
create function privado.ms(t timestamptz) returns bigint language sql immutable set search_path = '' as
$$ select round(extract(epoch from t) * 1000)::bigint $$;
create function privado.de_ms(v text) returns timestamptz language sql immutable set search_path = '' as
$$ select to_timestamp(v::float8 / 1000) $$;
create function privado.pesos(v bigint) returns text language sql immutable set search_path = '' as
$$ select '$' || replace(to_char(abs(v), 'FM999,999,999,999,999,990'), ',', '.') $$;

create function privado.exigir(cumple boolean, mensaje text) returns void language plpgsql set search_path = '' as $$
begin
  if not coalesce(cumple, false) then raise exception using errcode = 'P0001', message = coalesce(mensaje, 'Dato no válido.'); end if;
end $$;
create function privado.limpio(v text) returns text language sql immutable set search_path = '' as
$$ select btrim(coalesce(v, ''), E' \t\r\n') $$;
create function privado.texto(v text, nombre text) returns text language plpgsql set search_path = '' as $$
begin
  perform privado.exigir(privado.limpio(v) <> '', nombre || ' es obligatorio.');
  perform privado.exigir(length(v) <= 500, nombre || ' es demasiado largo.');
  return privado.limpio(v);
end $$;
create function privado.importe(v jsonb, nombre text, minimo bigint default 0) returns bigint language plpgsql set search_path = '' as $$
declare x numeric;
begin
  if jsonb_typeof(v) = 'number' then x := (v #>> '{}')::numeric; end if;
  perform privado.exigir(x = trunc(x) and x >= minimo and x <= 9007199254740991,
    nombre || ' debe ser un valor en pesos sin decimales' || case when minimo > 0 then ' mayor que cero' else '' end || '.');
  return x::bigint;
end $$;
create function privado.distancia_km(lat1 float8, lng1 float8, lat2 float8, lng2 float8) returns float8 language sql immutable set search_path = '' as $$
  select 12742 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2) + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;

-- ----------------------------------------------------------------- Quién actúa
create function privado.permiso(u public.usuarios, p text) returns boolean language sql immutable set search_path = '' as $$
  select u.rol = 'central' and u.estado = 'aprobada' and coalesce(case u.subrol
    when 'administracion' then p in ('cuentas', 'despacho', 'caja', 'configuracion', 'auditoria')
    when 'despacho' then p = 'despacho'
    when 'caja' then p = 'caja' end, false)
$$;
create function privado.actor() returns public.usuarios language plpgsql stable set search_path = '' as $$
declare u public.usuarios;
begin
  select * into u from public.usuarios where id = auth.uid();
  perform privado.exigir(u.id is not null, 'Inicia sesión para continuar.');
  perform privado.exigir(u.estado = 'aprobada', 'Tu cuenta no está aprobada para operar.');
  return u;
end $$;
create function privado.central(p text) returns public.usuarios language plpgsql stable set search_path = '' as $$
declare u public.usuarios := privado.actor();
begin
  perform privado.exigir(privado.permiso(u, p), 'Tu perfil no tiene permiso para esta acción.');
  return u;
end $$;
create function privado.con_rol(r text) returns public.usuarios language plpgsql stable set search_path = '' as $$
declare u public.usuarios := privado.actor();
begin
  perform privado.exigir(u.rol = r, 'Tu perfil no tiene permiso para esta acción.');
  return u;
end $$;
create function privado.nombre_movil(m uuid) returns text language sql stable set search_path = '' as
$$ select 'Móvil ' || coalesce((select codigo from public.moviles where id = m), '—') $$;
create function privado.nombre_contraparte(tipo text, c uuid) returns text language sql stable set search_path = '' as
$$ select case when tipo = 'movil' then privado.nombre_movil(c) else coalesce((select nombre from public.emprendimientos where id = c), '—') end $$;
create function privado.nombre_actor() returns text language sql stable set search_path = '' as $$
  select coalesce((select case rol when 'movil' then privado.nombre_movil(id) when 'central' then 'Central · ' || nombre else nombre end
    from public.usuarios where id = auth.uid()), 'Público')
$$;

-- ------------------------------------------------------------------- Consultas
create function privado.zona_de(p_lat float8, p_lng float8) returns uuid language sql stable set search_path = '' as $$
  select id from public.zonas
  where activa and privado.distancia_km(lat, lng, p_lat, p_lng) <= radio_km
  order by privado.distancia_km(lat, lng, p_lat, p_lng), n limit 1
$$;
create function privado.saldo_cargo(c uuid) returns bigint language sql stable set search_path = '' as $$
  select g.importe - coalesce((select sum(a.importe) from public.aplicaciones a join public.pagos p on p.id = a.pago_id
    where a.cargo_id = g.id and p.estado = 'verificado'), 0)::bigint
  from public.cargos g where g.id = c
$$;
create function privado.saldo_destinatario(d uuid) returns bigint language sql stable set search_path = '' as $$
  select coalesce(sum(privado.saldo_cargo(id)), 0)::bigint from public.cargos
  where domicilio_id = d and deudor = 'destinatario' and not anulado
$$;
create function privado.vigente(d uuid) returns public.asignaciones language sql stable set search_path = '' as
$$ select * from public.asignaciones where domicilio_id = d and cerrada is null $$;
/* Motivo por el que el móvil no puede recibir servicios, o null si puede. */
create function privado.impedimento(m uuid, suponer_disponible boolean default false) returns text language plpgsql stable set search_path = '' as $$
declare v text;
begin
  if (select estado from public.usuarios where id = m) is distinct from 'aprobada' then return 'La cuenta no está aprobada'; end if;
  select tipo into v from public.documentos where movil_id = m and vence < privado.ahora() order by tipo limit 1;
  if found then return case v when 'soat' then 'SOAT vencido' else 'Licencia vencida' end; end if;
  if exists (select 1 from public.documentos where movil_id = m and estado <> 'aprobado') then return 'Documentos sin aprobar'; end if;
  if not suponer_disponible and not (select disponible from public.moviles where id = m) then return 'No está disponible'; end if;
  if (select count(*) from public.asignaciones where movil_id = m and cerrada is null) >= (select limite_por_movil from public.configuracion)
    then return 'Alcanzó el límite de servicios'; end if;
  return null;
end $$;

-- ------------------------------------------------------- Piezas de los comandos
create function privado.domicilio(d uuid) returns public.domicilios language plpgsql stable set search_path = '' as $$
declare r public.domicilios;
begin
  select * into r from public.domicilios where id = d;
  perform privado.exigir(r.id is not null, 'El domicilio no existe.');
  return r;
end $$;
/* El emprendimiento solo opera lo suyo. No revela si el registro ajeno existe. */
create function privado.domicilio_propio(d uuid) returns public.domicilios language plpgsql stable set search_path = '' as $$
declare u public.usuarios := privado.con_rol('emprendimiento'); r public.domicilios;
begin
  select * into r from public.domicilios where id = d and emprendimiento_id = u.id;
  perform privado.exigir(r.id is not null, 'El domicilio no existe.');
  return r;
end $$;
create function privado.domicilio_asignado(d uuid) returns public.domicilios language plpgsql stable set search_path = '' as $$
declare u public.usuarios := privado.con_rol('movil');
begin
  perform privado.exigir((privado.vigente(d)).movil_id = u.id, 'Este servicio ya no está asignado a ti.');
  return privado.domicilio(d);
end $$;
create function privado.existe_contraparte(tipo text, c uuid) returns void language plpgsql stable set search_path = '' as $$
begin
  if tipo = 'movil' then perform privado.exigir(exists (select 1 from public.moviles where id = c), 'El móvil no existe.');
  else perform privado.exigir(exists (select 1 from public.emprendimientos where id = c), 'El emprendimiento no existe.'); end if;
end $$;

create function privado.evento(d uuid, titulo text, detalle text default '', inconsistencia boolean default false, actor text default null) returns void language sql set search_path = '' as $$
  insert into public.eventos (domicilio_id, titulo, detalle, actor, fecha, capturado, inconsistencia)
  values (d, titulo, coalesce(detalle, ''), coalesce(actor, privado.nombre_actor()), privado.ahora(),
    privado.de_ms(nullif(current_setting('domi.capturado', true), '')), inconsistencia)
$$;
create function privado.auditar(accion text, detalle text) returns void language sql set search_path = '' as
$$ insert into public.auditoria (fecha, actor, accion, detalle) values (privado.ahora(), privado.nombre_actor(), accion, detalle) $$;
create function privado.avisar(para text, texto text, d uuid default null) returns void language sql set search_path = '' as
$$ insert into public.notificaciones (para, texto, domicilio_id, fecha) values (para, texto, d, privado.ahora()) $$;

create function privado.pasar(d uuid, desde text[], hacia text) returns void language plpgsql set search_path = '' as $$
declare r public.domicilios := privado.domicilio(d);
begin
  perform privado.exigir(r.estado = any (desde), 'El domicilio ' || r.codigo || ' cambió de estado. Revisa la información actualizada.');
  perform privado.auditar('Estado', r.codigo || ': ' || r.estado || ' → ' || hacia);
  update public.domicilios set estado = hacia where id = d;
end $$;
create function privado.cargo(d uuid, e uuid, p_concepto text, p_deudor text, p_acreedor text, p_importe bigint, p_periodo text default null) returns void language sql set search_path = '' as $$
  insert into public.cargos (domicilio_id, emprendimiento_id, concepto, deudor, acreedor, importe, fecha, periodo)
  values (d, e, p_concepto, p_deudor, p_acreedor, p_importe, privado.ahora(), p_periodo)
$$;
create function privado.movimiento(tipo text, c uuid, p_concepto text, p_importe bigint, d uuid default null) returns void language sql set search_path = '' as $$
  insert into public.movimientos (contraparte, contraparte_id, concepto, importe, domicilio_id, fecha)
  select tipo, c, p_concepto, p_importe, d, privado.ahora() where p_importe <> 0
$$;
/* Cargo del emprendimiento con la central, que entra a su próxima liquidación. */
create function privado.cobrar(e uuid, p_concepto text, texto text, p_importe bigint, d uuid default null, p_periodo text default null) returns void language plpgsql set search_path = '' as $$
begin
  if p_importe = 0 then return; end if;
  perform privado.cargo(d, e, p_concepto, 'emprendimiento', 'central', p_importe, p_periodo);
  perform privado.movimiento('emprendimiento', e, texto, p_importe, d);
end $$;
create function privado.cerrar(d uuid) returns void language sql set search_path = '' as $$
  update public.asignaciones set cerrada = privado.ahora() where domicilio_id = d and cerrada is null;
  delete from public.ofertas where domicilio_id = d;
  update public.domicilios set cerrado = privado.ahora() where id = d;
  -- El enlace deja de servir poco después de terminar el servicio.
  update public.enlaces set vence = least(vence, privado.ahora() + interval '2 hours') where domicilio_id = d;
$$;

/* Aplica un pago verificado a los cargos del destinatario y genera los movimientos que origina. */
create function privado.aplicar_pago(p_pago uuid) returns void language plpgsql set search_path = '' as $$
declare p public.pagos; d public.domicilios; c record; saldo bigint; resto bigint; v bigint;
begin
  select * into p from public.pagos where id = p_pago;
  d := privado.domicilio(p.domicilio_id);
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
create function privado.exigir_prueba(d public.domicilios, x jsonb) returns void language plpgsql set search_path = '' as $$
begin
  perform privado.exigir(coalesce(x ->> 'valor', '') <> '', 'Registra una prueba para continuar.');
  if x ->> 'tipo' = 'codigo' then perform privado.exigir(x ->> 'valor' = d.codigo_entrega, 'El código no coincide con el del destinatario.');
  else perform privado.exigir(x ->> 'valor' ~ '^data:image/(png|jpeg|webp);base64,', 'La prueba debe ser una imagen.'); end if;
end $$;

-- --------------------------------------------------------------------- Cuentas
create function privado.c_registrar_cuenta(x jsonb, p_id uuid, p_usuario text) returns text language plpgsql set search_path = '' as $$
declare v_correo text := lower(privado.limpio(x ->> 'correo')); v_nombre text := privado.texto(x ->> 'nombre', 'El nombre'); v_codigo int;
begin
  perform privado.exigir(v_correo ~ '^\S+@\S+\.\S+$' and length(v_correo) <= 200, 'Escribe un correo válido.');
  perform privado.exigir(length(regexp_replace(coalesce(x ->> 'telefono', ''), '\D', '', 'g')) between 7 and 20 and length(x ->> 'telefono') <= 30, 'Escribe un teléfono válido.');
  perform privado.exigir(not exists (select 1 from public.usuarios where correo = v_correo), 'Ya existe una cuenta con ese correo.');
  perform privado.exigir(x ->> 'rol' in ('movil', 'emprendimiento'), 'Elige el tipo de cuenta.');
  insert into public.usuarios (id, usuario, nombre, correo, telefono, rol, estado, creado)
    values (p_id, p_usuario, v_nombre, v_correo, privado.limpio(x ->> 'telefono'), x ->> 'rol', 'pendiente', privado.ahora());
  if x ->> 'rol' = 'emprendimiento' then
    insert into public.emprendimientos (id, nombre, direccion, lat, lng) values (p_id, privado.texto(x ->> 'negocio', 'El nombre del negocio'),
      privado.texto(x #>> '{punto,direccion}', 'La dirección'), (x #>> '{punto,lat}')::float8, (x #>> '{punto,lng}')::float8);
  else
    perform privado.texto(x ->> 'identificacion', 'La identificación');
    perform privado.texto(x ->> 'placa', 'La placa');
    perform privado.texto(x #>> '{licencia,numero}', 'El número de licencia');
    perform privado.texto(x #>> '{soat,numero}', 'El número de SOAT');
    perform privado.exigir(privado.de_ms(x #>> '{licencia,vence}') > privado.ahora() and privado.de_ms(x #>> '{soat,vence}') > privado.ahora(), 'La licencia y el SOAT deben estar vigentes.');
    update public.consecutivos set valor = valor + 1 where nombre = 'movil' returning valor into v_codigo;
    insert into public.moviles (id, codigo, identificacion, placa)
      values (p_id, lpad(v_codigo::text, greatest(3, length(v_codigo::text)), '0'), privado.limpio(x ->> 'identificacion'), upper(privado.limpio(x ->> 'placa')));
    insert into public.documentos select p_id, t, x #>> array[t, 'numero'], privado.de_ms(x #>> array[t, 'vence']), 'en_revision' from unnest(array['licencia', 'soat']) t;
  end if;
  perform privado.avisar('central', v_nombre || ' solicita una cuenta de ' || case x ->> 'rol' when 'movil' then 'móvil' else 'emprendimiento' end || '.');
  return p_id::text;
end $$;

create function privado.c_cambiar_estado_cuenta(x jsonb) returns text language plpgsql set search_path = '' as $$
declare a public.usuarios := privado.central('cuentas'); u public.usuarios; v_estado text := x ->> 'estado'; v_motivo text := privado.limpio(x ->> 'motivo'); activos int;
begin
  select * into u from public.usuarios where id = (x ->> 'usuarioId')::uuid;
  perform privado.exigir(u.id is not null, 'La cuenta no existe.');
  perform privado.exigir(u.id <> a.id, 'No puedes cambiar el estado de tu propia cuenta.');
  perform privado.exigir(v_estado in ('aprobada', 'rechazada', 'suspendida'), 'El estado no es válido.');
  if v_estado <> 'aprobada' then perform privado.texto(v_motivo, 'El motivo'); end if;
  update public.usuarios set estado = v_estado, motivo_estado = nullif(v_motivo, '') where id = u.id;
  if u.rol = 'movil' then
    if v_estado = 'aprobada' then
      update public.documentos set estado = 'aprobado' where movil_id = u.id and estado = 'en_revision' and vence > privado.ahora();
    else
      update public.moviles set disponible = false where id = u.id;
      delete from public.ofertas where movil_id = u.id;
      select count(*) into activos from public.asignaciones where movil_id = u.id and cerrada is null;
      if activos > 0 then perform privado.avisar('central', privado.nombre_movil(u.id) || ' quedó inactivo con ' || activos || ' servicio(s) por reasignar.'); end if;
    end if;
  end if;
  perform privado.auditar('Cuenta', u.nombre || ': ' || v_estado || case when v_motivo <> '' then ' (' || v_motivo || ')' else '' end);
  perform privado.avisar(u.id::text, case when v_estado = 'aprobada' then 'Tu cuenta fue aprobada.' else 'Tu cuenta quedó ' || v_estado || ': ' || v_motivo end);
  return null;
end $$;
create function privado.c_cambiar_subrol(x jsonb) returns text language plpgsql set search_path = '' as $$
declare a public.usuarios := privado.central('cuentas'); u public.usuarios;
begin
  perform privado.exigir((x ->> 'usuarioId')::uuid <> a.id, 'No puedes cambiar tus propios permisos.');
  select * into u from public.usuarios where id = (x ->> 'usuarioId')::uuid and rol = 'central';
  perform privado.exigir(u.id is not null, 'La cuenta no existe.');
  perform privado.auditar('Permisos', u.nombre || ': ' || u.subrol || ' → ' || (x ->> 'subrol'));
  update public.usuarios set subrol = x ->> 'subrol' where id = u.id;
  return null;
end $$;

create function privado.c_actualizar_documento(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('movil'); v_numero text := privado.texto(x ->> 'numero', 'El número');
begin
  perform privado.exigir(privado.de_ms(x ->> 'vence') > privado.ahora(), 'El documento debe estar vigente.');
  update public.documentos set numero = v_numero, vence = privado.de_ms(x ->> 'vence'), estado = 'en_revision' where movil_id = u.id and tipo = x ->> 'tipo';
  perform privado.exigir(found, 'El documento no existe.');
  perform privado.avisar('central', privado.nombre_movil(u.id) || ' actualizó su ' || case x ->> 'tipo' when 'soat' then 'SOAT' else 'licencia' end || '.');
  return null;
end $$;
create function privado.c_revisar_documento(x jsonb) returns text language plpgsql set search_path = '' as $$
declare a public.usuarios := privado.central('cuentas'); m uuid := (x ->> 'movilId')::uuid; aprobar boolean := (x ->> 'aprobar')::boolean; doc public.documentos;
  v_nombre text := case x ->> 'tipo' when 'soat' then 'SOAT' else 'Licencia' end;
begin
  perform privado.existe_contraparte('movil', m);
  select * into doc from public.documentos where movil_id = m and tipo = x ->> 'tipo';
  if aprobar then perform privado.exigir(doc.vence > privado.ahora(), 'No se puede aprobar un documento vencido.'); end if;
  update public.documentos set estado = case when aprobar then 'aprobado' else 'rechazado' end where movil_id = m and tipo = doc.tipo;
  perform privado.auditar('Documento', privado.nombre_movil(m) || ': ' || v_nombre || case when aprobar then ' aprobado' else ' rechazado' end);
  perform privado.avisar(m::text, v_nombre || case when aprobar then ': documento aprobado.' else ': documento rechazado, vuelve a registrarlo.' end);
  return null;
end $$;
create function privado.c_cambiar_disponibilidad(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('movil'); v boolean := (x ->> 'disponible')::boolean; imp text;
begin
  if v then
    imp := privado.impedimento(u.id, true);
    perform privado.exigir(imp is null or imp like 'Alcanzó%', 'No puedes activarte: ' || lower(imp) || '.');
  else delete from public.ofertas where movil_id = u.id; end if;
  update public.moviles set disponible = v where id = u.id;
  return null;
end $$;
create function privado.c_enviar_ubicacion(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('movil'); v_capturada timestamptz := privado.de_ms(x ->> 'capturada');
begin
  perform privado.exigir((select disponible from public.moviles where id = u.id)
    or exists (select 1 from public.asignaciones where movil_id = u.id and cerrada is null), 'La ubicación solo se comparte disponible o en servicio.');
  perform privado.exigir(abs((x ->> 'lat')::float8) <= 90 and abs((x ->> 'lng')::float8) <= 180, 'La posición no es válida.');
  -- Una posición que llega tarde no reemplaza a una más reciente.
  insert into public.ubicaciones as a values (u.id, (x ->> 'lat')::float8, (x ->> 'lng')::float8, least((x ->> 'precision')::float8, 1000000)::int,
    least(v_capturada, privado.ahora()), privado.ahora(), (x ->> 'rumbo')::float8, (x ->> 'simulada')::boolean)
  on conflict (movil_id) do update set lat = excluded.lat, lng = excluded.lng, precision_m = excluded.precision_m, capturada = excluded.capturada,
    recibida = excluded.recibida, rumbo = excluded.rumbo, simulada = excluded.simulada where a.capturada <= v_capturada;
  return null;
end $$;
create function privado.c_guardar_direccion(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('emprendimiento');
begin
  insert into public.direcciones (emprendimiento_id, etiqueta, direccion, lat, lng) values (u.id, privado.texto(x ->> 'etiqueta', 'La etiqueta'),
    privado.texto(x #>> '{punto,direccion}', 'La dirección'), (x #>> '{punto,lat}')::float8, (x #>> '{punto,lng}')::float8);
  return null;
end $$;
create function privado.c_borrar_direccion(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('emprendimiento');
begin
  delete from public.direcciones where id = (x ->> 'direccionId')::uuid and emprendimiento_id = u.id;
  return null;
end $$;

-- -------------------------------------------------------------------- Finanzas
create function privado.c_registrar_pago(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.actor(); d public.domicilios; p public.pagos; v_importe bigint := privado.importe(x -> 'importe', 'El pago', 1);
  posterior boolean; v_ref text := privado.limpio(x ->> 'referencia');
begin
  d := case when u.rol = 'central' then privado.domicilio((x ->> 'domicilioId')::uuid) else privado.domicilio_propio((x ->> 'domicilioId')::uuid) end;
  perform privado.exigir(d.estado not in ('cancelado', 'devuelto'), 'El servicio está cerrado y no admite pagos.');
  posterior := d.estado = 'entregado';
  if u.rol = 'central' then perform privado.exigir(privado.permiso(u, 'caja') or privado.permiso(u, 'despacho'), 'Tu perfil no tiene permiso para esta acción.'); end if;
  if posterior then
    perform privado.central('caja');
    perform privado.exigir(x ->> 'receptor' in ('central', 'emprendimiento'), 'Indica quién recibió el pago.');
  else perform privado.exigir(x ->> 'receptor' = 'emprendimiento', 'Antes de la entrega solo se registran abonos recibidos por el emprendimiento.'); end if;
  if x ->> 'medio' <> 'efectivo' then perform privado.texto(v_ref, 'La referencia del pago'); end if;
  perform privado.exigir(v_ref = '' or not exists (select 1 from public.pagos where domicilio_id = d.id and medio = x ->> 'medio' and referencia = v_ref and estado <> 'rechazado'),
    'Ya existe un pago con esa referencia para este domicilio.');
  insert into public.pagos (domicilio_id, tipo, importe, medio, receptor, referencia, estado, registrado_por, fecha)
    values (d.id, case when posterior then 'posterior' else 'abono' end, v_importe, x ->> 'medio', x ->> 'receptor', v_ref, 'informado', privado.nombre_actor(), privado.ahora())
    returning * into p;
  if (x ->> 'confirmado')::boolean then perform privado.aplicar_pago(p.id); p.estado := 'verificado'; end if;
  perform privado.evento(d.id, case when posterior then 'Pago posterior' else 'Abono' end, privado.pesos(p.importe) || ' · ' || p.medio || ' · ' || p.estado);
  return p.id::text;
end $$;
create function privado.c_revisar_pago(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.actor(); p public.pagos; d public.domicilios; ok boolean := (x ->> 'verificar')::boolean; v text;
begin
  select * into p from public.pagos where id = (x ->> 'pagoId')::uuid;
  perform privado.exigir(p.id is not null, 'El pago no existe.');
  if u.rol = 'central' then perform privado.central('caja'); d := privado.domicilio(p.domicilio_id);
  else
    d := privado.domicilio_propio(p.domicilio_id);
    -- El emprendimiento confirma sus abonos; los recaudos del servicio los concilia caja.
    perform privado.exigir(p.tipo = 'abono', 'Este pago lo verifica la central.');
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
create function privado.c_informar_entrega_dinero(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('movil'); v_importe bigint := privado.importe(x -> 'importe', 'La entrega', 1); v_id uuid;
begin
  if x ->> 'medio' <> 'efectivo' then perform privado.texto(x ->> 'referencia', 'La referencia'); end if;
  insert into public.entregas_dinero (movil_id, importe, medio, referencia, estado, fecha)
    values (u.id, v_importe, x ->> 'medio', privado.limpio(x ->> 'referencia'), 'informado', privado.ahora()) returning id into v_id;
  perform privado.avisar('central', privado.nombre_movil(u.id) || ' informa una entrega de ' || privado.pesos(v_importe) || '.');
  return v_id::text;
end $$;
create function privado.c_revisar_entrega_dinero(x jsonb) returns text language plpgsql set search_path = '' as $$
declare a public.usuarios := privado.central('caja'); e public.entregas_dinero; ok boolean := (x ->> 'verificar')::boolean;
begin
  select * into e from public.entregas_dinero where id = (x ->> 'entregaId')::uuid;
  perform privado.exigir(e.id is not null, 'La entrega no existe.');
  perform privado.exigir(e.estado = 'informado', 'La entrega ya fue revisada.');
  update public.entregas_dinero set estado = case when ok then 'verificado' else 'rechazado' end where id = e.id;
  if ok then perform privado.movimiento('movil', e.movil_id, 'Entrega de dinero (' || e.medio || ')', -e.importe); end if;
  perform privado.auditar('Caja', privado.nombre_movil(e.movil_id) || ': entrega de ' || privado.pesos(e.importe) || case when ok then ' verificado' else ' rechazado' end);
  perform privado.avisar(e.movil_id::text, 'Tu entrega de ' || privado.pesos(e.importe) || ' fue ' || case when ok then 'verificada.' else 'rechazada.' end);
  return null;
end $$;
create function privado.c_registrar_ajuste(x jsonb) returns text language plpgsql set search_path = '' as $$
declare a public.usuarios := privado.central('caja'); v numeric; v_motivo text; c uuid := (x ->> 'contraparteId')::uuid;
begin
  if jsonb_typeof(x -> 'importe') = 'number' then v := (x ->> 'importe')::numeric; end if;
  perform privado.exigir(v = trunc(v) and v <> 0 and abs(v) <= 9007199254740991, 'El ajuste debe ser un valor en pesos distinto de cero.');
  v_motivo := privado.texto(x ->> 'motivo', 'El motivo');
  perform privado.existe_contraparte(x ->> 'contraparte', c);
  perform privado.movimiento(x ->> 'contraparte', c, 'Ajuste: ' || v_motivo, v::bigint);
  perform privado.auditar('Ajuste', privado.nombre_contraparte(x ->> 'contraparte', c) || ': ' || case when v < 0 then '−' else '+' end || privado.pesos(v::bigint) || ' (' || v_motivo || ')');
  return null;
end $$;
create function privado.c_liquidar(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.central('caja'); tipo text := x ->> 'contraparte'; c uuid := (x ->> 'contraparteId')::uuid; v_pagado bigint; v_esperado bigint; cuantos int;
  dif bigint; num int; v_codigo text; v_id uuid := gen_random_uuid(); v_desde timestamptz := privado.de_ms(x ->> 'desde'); v_hasta timestamptz := privado.de_ms(x ->> 'hasta'); v_nota text := privado.limpio(x ->> 'nota');
begin
  perform privado.existe_contraparte(tipo, c);
  v_pagado := privado.importe(x -> 'pagado', 'El valor pagado');
  if tipo = 'movil' then
    perform privado.exigir(not exists (select 1 from public.entregas_dinero where movil_id = c and estado = 'informado'), 'Revisa primero las entregas de dinero informadas por el móvil.');
  end if;
  select count(*), coalesce(sum(importe), 0) into cuantos, v_esperado from public.movimientos
    where contraparte = tipo and contraparte_id = c and liquidacion_id is null and fecha between v_desde and v_hasta;
  perform privado.exigir(cuantos > 0, 'No hay movimientos por liquidar en ese período.');
  perform privado.exigir(v_esperado = (x ->> 'esperado')::numeric, 'Hay movimientos nuevos. Revisa el total antes de confirmar.');
  dif := v_pagado - abs(v_esperado);
  if dif <> 0 then perform privado.texto(v_nota, 'La explicación de la diferencia'); end if;
  update public.consecutivos set valor = valor + 1 where nombre = 'liquidacion' returning valor into num;
  v_codigo := 'LIQ-' || lpad(num::text, greatest(3, length(num::text)), '0');
  insert into public.liquidaciones (id, codigo, contraparte, contraparte_id, desde, hasta, esperado, pagado, diferencia, nota, autor_id, fecha)
    values (v_id, v_codigo, tipo, c, v_desde, v_hasta, v_esperado, v_pagado, dif, v_nota, u.id, privado.ahora());
  update public.movimientos set liquidacion_id = v_id
    where contraparte = tipo and contraparte_id = c and liquidacion_id is null and fecha between v_desde and v_hasta;
  -- RFN09: la diferencia no se descuenta sola; queda como saldo pendiente visible.
  perform privado.movimiento(tipo, c, 'Diferencia pendiente de ' || v_codigo, v_esperado - case when v_esperado < 0 then -v_pagado else v_pagado end);
  perform privado.auditar('Liquidación', v_codigo || ' ' || privado.nombre_contraparte(tipo, c) || ': esperado ' || privado.pesos(v_esperado) || ', pagado ' || privado.pesos(v_pagado));
  perform privado.avisar(c::text, v_codigo || ' emitida' || case when dif <> 0 then ' con diferencia de ' || privado.pesos(dif) else '' end || '.');
  return v_id::text;
end $$;
create function privado.c_guardar_acuerdo(x jsonb) returns text language plpgsql set search_path = '' as $$
declare a public.usuarios := privado.central('configuracion'); e uuid := (x ->> 'emprendimientoId')::uuid; k jsonb := x -> 'acuerdo'; m bigint; pct numeric; v_base text; v_activo boolean;
begin
  perform privado.existe_contraparte('emprendimiento', e);
  if k ->> 'mensualidad' is not null then m := privado.importe(k -> 'mensualidad', 'La mensualidad'); end if;
  pct := (k ->> 'comisionPct')::numeric; v_base := k ->> 'baseComision'; v_activo := (k ->> 'activo')::boolean;
  if pct is not null then perform privado.exigir(pct between 0 and 100, 'La comisión debe estar entre 0 y 100 %.'); end if;
  -- CU12: con reglas incompletas no se activa el cobro.
  if v_activo then
    perform privado.exigir(coalesce(m, 0) > 0 or coalesce(pct, 0) > 0, 'Define una mensualidad o una comisión antes de activar.');
    perform privado.exigir(coalesce(pct, 0) = 0 or v_base is not null, 'Define sobre qué valor se calcula la comisión antes de activar.');
  end if;
  insert into public.acuerdos values (e, m, pct, v_base, v_activo, privado.ahora())
    on conflict (emprendimiento_id) do update set mensualidad = excluded.mensualidad, comision_pct = excluded.comision_pct,
      base_comision = excluded.base_comision, activo = excluded.activo, vigente_desde = excluded.vigente_desde;
  perform privado.auditar('Acuerdo', privado.nombre_contraparte('emprendimiento', e) || ': mensualidad ' || coalesce(privado.pesos(m), 'sin definir')
    || ', comisión ' || coalesce(pct::text, 'sin definir') || case when coalesce(pct, 0) > 0 then ' % sobre ' || coalesce(v_base, 'null') else '' end || ', ' || case when v_activo then 'activo' else 'inactivo' end);
  return null;
end $$;
create function privado.c_cobrar_mensualidad(x jsonb) returns text language plpgsql set search_path = '' as $$
declare a public.usuarios := privado.central('caja'); e uuid := (x ->> 'emprendimientoId')::uuid; k public.acuerdos; v_periodo text := x ->> 'periodo';
begin
  perform privado.exigir(v_periodo ~ '^\d{4}-(0[1-9]|1[0-2])$', 'El período no es válido.');
  perform privado.existe_contraparte('emprendimiento', e);
  select * into k from public.acuerdos where emprendimiento_id = e;
  perform privado.exigir(k.activo and k.mensualidad > 0, 'El emprendimiento no tiene una mensualidad activa.');
  perform privado.exigir(not exists (select 1 from public.cargos where emprendimiento_id = e and concepto = 'mensualidad' and periodo = v_periodo), 'La mensualidad de ese período ya fue cobrada.');
  perform privado.cobrar(e, 'mensualidad', 'Mensualidad ' || v_periodo, k.mensualidad, null, v_periodo);
  perform privado.auditar('Mensualidad', privado.nombre_contraparte('emprendimiento', e) || ': ' || v_periodo || ' por ' || privado.pesos(k.mensualidad));
  return null;
end $$;

-- ------------------------------------------------------------------- Operación
create function privado.c_crear_domicilio(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.actor(); e uuid := (x ->> 'emprendimientoId')::uuid; v_valor bigint; v_zona uuid; num int; d public.domicilios;
begin
  perform privado.exigir(case when u.rol = 'emprendimiento' then e = u.id else privado.permiso(u, 'despacho') end, 'Tu perfil no tiene permiso para esta acción.');
  perform privado.existe_contraparte('emprendimiento', e);
  perform privado.exigir((select estado = 'aprobada' from public.usuarios where id = e), 'El emprendimiento no está aprobado.');
  perform privado.texto(x ->> 'producto', 'El producto');
  perform privado.texto(x #>> '{destinatario,nombre}', 'El nombre del destinatario');
  perform privado.exigir(length(regexp_replace(coalesce(x #>> '{destinatario,telefono}', ''), '\D', '', 'g')) >= 7 and length(x #>> '{destinatario,telefono}') <= 30, 'Escribe un teléfono válido del destinatario.');
  perform privado.texto(x #>> '{recogida,direccion}', 'La dirección de recogida');
  perform privado.texto(x #>> '{entrega,direccion}', 'La dirección de entrega');
  perform privado.exigir(length(coalesce(x ->> 'referencia', '')) <= 500 and length(coalesce(x ->> 'indicaciones', '')) <= 1000, 'El texto es demasiado largo.');
  v_valor := privado.importe(x -> 'valorProducto', 'El valor del producto');
  perform privado.exigir(privado.zona_de((x #>> '{recogida,lat}')::float8, (x #>> '{recogida,lng}')::float8) is not null, 'El punto de recogida está fuera de la zona de cobertura.');
  v_zona := privado.zona_de((x #>> '{entrega,lat}')::float8, (x #>> '{entrega,lng}')::float8);
  perform privado.exigir(v_zona is not null, 'El punto de entrega está fuera de la zona de cobertura.');
  update public.consecutivos set valor = valor + 1 where nombre = 'domicilio' returning valor into num;
  insert into public.domicilios (codigo, emprendimiento_id, referencia, producto, valor_producto, destinatario_nombre, destinatario_telefono,
      recogida_direccion, recogida_lat, recogida_lng, entrega_direccion, entrega_lat, entrega_lng, zona_id, indicaciones, quien_paga, estado, codigo_entrega, creado)
    values ('DOM-' || num, e, coalesce(x ->> 'referencia', ''), x ->> 'producto', v_valor, x #>> '{destinatario,nombre}', x #>> '{destinatario,telefono}',
      x #>> '{recogida,direccion}', (x #>> '{recogida,lat}')::float8, (x #>> '{recogida,lng}')::float8,
      x #>> '{entrega,direccion}', (x #>> '{entrega,lat}')::float8, (x #>> '{entrega,lng}')::float8, v_zona, coalesce(x ->> 'indicaciones', ''), x ->> 'quienPaga', 'solicitado',
      lpad((('x' || substr(md5(gen_random_uuid()::text), 1, 7))::bit(28)::int % 10000)::text, 4, '0'), privado.ahora())
    returning * into d;
  if v_valor > 0 then perform privado.cargo(d.id, e, 'producto', 'destinatario', 'emprendimiento', v_valor); end if;
  perform privado.evento(d.id, 'Solicitado', d.producto || ' para ' || d.destinatario_nombre);
  if coalesce((x #>> '{abono,importe}')::numeric, 0) > 0 then
    perform privado.c_registrar_pago((x -> 'abono') || jsonb_build_object('domicilioId', d.id, 'receptor', 'emprendimiento'));
  end if;
  perform privado.avisar('central', 'Nueva solicitud ' || d.codigo || '.', d.id);
  return d.id::text;
end $$;

create function privado.c_cotizar(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.central('despacho'); v_importe bigint := privado.importe(x -> 'importe', 'La cotización', 1);
  d public.domicilios := privado.domicilio((x ->> 'domicilioId')::uuid); v int;
begin
  -- RO03: cambiar el precio tras la aceptación exige una nueva autorización.
  if d.estado = 'aceptado' then update public.cargos set anulado = true where domicilio_id = d.id and concepto = 'domicilio'; end if;
  perform privado.pasar(d.id, array['solicitado', 'cotizado', 'rechazado', 'aceptado'], 'cotizado');
  delete from public.ofertas where domicilio_id = d.id;
  select count(*) + 1 into v from public.cotizaciones where domicilio_id = d.id;
  insert into public.cotizaciones (domicilio_id, version, importe, creada, autor_id, vence)
    values (d.id, v, v_importe, privado.ahora(), u.id, privado.ahora() + (select vigencia_cotizacion_min from public.configuracion) * interval '1 minute');
  perform privado.evento(d.id, 'Cotizado', privado.pesos(v_importe) || ' · versión ' || v);
  perform privado.auditar('Precio', d.codigo || ': cotización v' || v || ' por ' || privado.pesos(v_importe));
  perform privado.avisar(d.emprendimiento_id::text, d.codigo || ' cotizado en ' || privado.pesos(v_importe) || '. Acéptalo o recházalo.', d.id);
  return null;
end $$;
create function privado.c_responder_cotizacion(x jsonb) returns text language plpgsql set search_path = '' as $$
declare d public.domicilios := privado.domicilio_propio((x ->> 'domicilioId')::uuid); c public.cotizaciones; acepta_ boolean := coalesce((x ->> 'acepta')::boolean, false); parte bigint; m record;
begin
  perform privado.exigir(d.estado = 'cotizado', 'El domicilio ' || d.codigo || ' no tiene una cotización por responder.');
  select * into c from public.cotizaciones where domicilio_id = d.id order by version desc limit 1;
  perform privado.exigir(c.version = (x ->> 'version')::int, 'La cotización cambió. Revisa el nuevo valor.');
  update public.cotizaciones set acepta = acepta_, respondida_por = d.emprendimiento_id, respondida = privado.ahora(), motivo = left(x ->> 'motivo', 500) where domicilio_id = d.id and version = c.version;
  if not acepta_ then
    perform privado.pasar(d.id, array['cotizado'], 'rechazado');
    perform privado.evento(d.id, 'Cotización rechazada', left(x ->> 'motivo', 500));
    perform privado.avisar('central', d.codigo || ': cotización rechazada.', d.id);
    return null;
  end if;
  perform privado.exigir(c.vence >= privado.ahora(), 'La cotización venció. Pide una nueva a la central.');
  if d.quien_paga = 'emprendimiento' then parte := c.importe;
  elsif d.quien_paga = 'destinatario' then parte := 0;
  else
    perform privado.exigir(x ->> 'parteEmprendimiento' is not null, 'Indica cuánto paga cada parte.');
    parte := privado.importe(x -> 'parteEmprendimiento', 'La parte del emprendimiento');
  end if;
  perform privado.exigir(parte <= c.importe, 'La parte del emprendimiento no puede superar el valor del domicilio.');
  if c.importe - parte > 0 then perform privado.cargo(d.id, d.emprendimiento_id, 'domicilio', 'destinatario', 'central', c.importe - parte); end if;
  if parte > 0 then perform privado.cargo(d.id, d.emprendimiento_id, 'domicilio', 'emprendimiento', 'central', parte); end if;
  perform privado.pasar(d.id, array['cotizado'], 'aceptado');
  insert into public.enlaces (domicilio_id, token, vence)
    values (d.id, gen_random_uuid()::text, privado.ahora() + (select vigencia_enlace_horas from public.configuracion) * interval '1 hour')
    on conflict (domicilio_id) do update set vence = excluded.vence;
  perform privado.evento(d.id, 'Cotización aceptada', privado.pesos(c.importe) || ': destinatario ' || privado.pesos(c.importe - parte) || ', emprendimiento ' || privado.pesos(parte));
  perform privado.avisar('central', d.codigo || ' aceptado: listo para asignar.', d.id);
  for m in select v.id from public.moviles v join public.usuarios u on u.id = v.id order by u.n loop
    if privado.impedimento(m.id) is null then perform privado.avisar(m.id::text, 'Nuevo servicio disponible: ' || d.codigo || '.'); end if;
  end loop;
  return null;
end $$;

create function privado.c_ofertar(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('movil'); d public.domicilios := privado.domicilio((x ->> 'domicilioId')::uuid); imp text;
begin
  perform privado.exigir(d.estado = 'aceptado', 'Este servicio ya no está disponible.');
  imp := privado.impedimento(u.id);
  perform privado.exigir(imp is null, 'No puedes ofertar: ' || lower(imp) || '.');
  insert into public.ofertas (domicilio_id, movil_id, fecha) values (d.id, u.id, privado.ahora()) on conflict do nothing;
  if found then perform privado.avisar('central', privado.nombre_movil(u.id) || ' ofertó por ' || d.codigo || '.', d.id); end if;
  return null;
end $$;
create function privado.c_retirar_oferta(x jsonb) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.con_rol('movil');
begin
  delete from public.ofertas where domicilio_id = (x ->> 'domicilioId')::uuid and movil_id = u.id;
  return null;
end $$;
create function privado.c_asignar(x jsonb) returns text language plpgsql set search_path = '' as $$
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
  delete from public.ofertas where domicilio_id = d.id;
  perform privado.evento(d.id, case when hay then 'Reasignado' else 'Asignado' end, privado.nombre_movil(m) || coalesce(' · ' || v_motivo, ''));
  perform privado.auditar('Asignación', d.codigo || ' → ' || privado.nombre_movil(m) || case when hay then ' (antes ' || privado.nombre_movil(previa.movil_id) || ': ' || v_motivo || ')' else '' end);
  perform privado.avisar(m::text, 'Te asignaron ' || d.codigo || '.', d.id);
  perform privado.avisar(d.emprendimiento_id::text, d.codigo || ' asignado a ' || privado.nombre_movil(m) || '.', d.id);
  return null;
end $$;
create function privado.c_recoger(x jsonb) returns text language plpgsql set search_path = '' as $$
declare d public.domicilios := privado.domicilio_asignado((x ->> 'domicilioId')::uuid);
begin
  perform privado.pasar(d.id, array['asignado'], 'recogido');
  perform privado.evento(d.id, 'Recogido');
  perform privado.avisar(d.emprendimiento_id::text, d.codigo || ' fue recogido y va en camino.', d.id);
  return null;
end $$;
create function privado.c_entregar(x jsonb) returns text language plpgsql set search_path = '' as $$
declare d public.domicilios := privado.domicilio_asignado((x ->> 'domicilioId')::uuid); saldo bigint; total bigint := 0; falta bigint; r jsonb; v bigint; c record; k public.acuerdos; v_pago uuid;
  v_nota text := privado.limpio(left(x ->> 'nota', 500)); base bigint;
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
      perform privado.exigir(r ->> 'receptor' <> 'movil', 'Las transferencias deben llegar a la central o al emprendimiento.');
      perform privado.texto(r ->> 'referencia', 'La referencia de la transferencia');
    end if;
  end loop;
  perform privado.exigir(total <= saldo, 'El recaudo de ' || privado.pesos(total) || ' supera el saldo de ' || privado.pesos(saldo) || '.');
  falta := saldo - total;
  perform privado.exigir(falta = 0 or v_nota <> '', 'Faltan ' || privado.pesos(falta) || ' por recaudar. Explica el motivo para continuar.');
  for r in select * from jsonb_array_elements(x -> 'recaudos') loop
    insert into public.pagos (domicilio_id, tipo, importe, medio, receptor, movil_id, referencia, estado, registrado_por, fecha)
      values (d.id, 'recaudo', (r ->> 'importe')::bigint, r ->> 'medio', r ->> 'receptor', auth.uid(), privado.limpio(r ->> 'referencia'), 'informado', privado.nombre_actor(), privado.ahora())
      returning id into v_pago;
    if r ->> 'receptor' = 'movil' then perform privado.aplicar_pago(v_pago);
    else perform privado.avisar('central', 'Verifica la transferencia de ' || privado.pesos((r ->> 'importe')::bigint) || ' de ' || d.codigo || '.', d.id); end if;
  end loop;
  for c in select importe from public.cargos where domicilio_id = d.id and concepto = 'domicilio' and deudor = 'emprendimiento' and not anulado order by n loop
    perform privado.movimiento('emprendimiento', d.emprendimiento_id, 'Domicilio a cargo ' || d.codigo, c.importe, d.id);
  end loop;
  select * into k from public.acuerdos where emprendimiento_id = d.emprendimiento_id;
  if k.activo and k.comision_pct > 0 and k.base_comision is not null then
    base := case k.base_comision when 'producto' then d.valor_producto else (select importe from public.cotizaciones where domicilio_id = d.id order by version desc limit 1) end;
    perform privado.cobrar(d.emprendimiento_id, 'comision', 'Comisión ' || d.codigo, round(base * k.comision_pct / 100)::bigint, d.id);
  end if;
  insert into public.pruebas values (d.id, 'entrega', x #>> '{prueba,tipo}', x #>> '{prueba,valor}');
  perform privado.pasar(d.id, array['recogido'], 'entregado');
  perform privado.cerrar(d.id);
  perform privado.evento(d.id, 'Entregado', concat_ws(' · ', case when total > 0 then 'Recaudo ' || privado.pesos(total) else 'Sin recaudo' end,
    nullif(case when falta > 0 then 'Faltaron ' || privado.pesos(falta) || ': ' || v_nota else v_nota end, '')), falta > 0);
  perform privado.avisar(d.emprendimiento_id::text, d.codigo || ' fue entregado.', d.id);
  perform privado.avisar('central', d.codigo || case when falta > 0 then ' entregado con faltante de ' || privado.pesos(falta) || '.' else ' entregado.' end, d.id);
  return null;
end $$;

create function privado.c_reportar_novedad(x jsonb) returns text language plpgsql set search_path = '' as $$
declare d public.domicilios := privado.domicilio_asignado((x ->> 'domicilioId')::uuid); v_detalle text; num int;
begin
  perform privado.exigir(d.estado in ('asignado', 'recogido'), 'El domicilio ' || d.codigo || ' no admite una novedad ahora.');
  v_detalle := privado.texto(x ->> 'detalle', 'El detalle de la novedad');
  perform privado.pasar(d.id, array['asignado', 'recogido'], 'novedad');
  insert into public.novedades (domicilio_id, motivo, detalle, fecha, estado_previo) values (d.id, x ->> 'motivo', v_detalle, privado.ahora(), d.estado);
  select count(*) into num from public.novedades where domicilio_id = d.id;
  perform privado.evento(d.id, 'Novedad (intento ' || num || ')', v_detalle);
  perform privado.avisar('central', 'Novedad en ' || d.codigo || ': ' || v_detalle, d.id);
  perform privado.avisar(d.emprendimiento_id::text, 'Novedad en ' || d.codigo || ': ' || v_detalle, d.id);
  return null;
end $$;
create function privado.c_resolver_novedad(x jsonb) returns text language plpgsql set search_path = '' as $$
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
    perform privado.cobrar(d.emprendimiento_id, 'cancelacion', 'Cancelación ' || d.codigo, v, d.id);
    perform privado.cerrar(d.id);
    perform privado.evento(d.id, 'Cancelado', v_nota);
    perform privado.avisar(v_movil, d.codigo || ' fue cancelado.');
    perform privado.avisar(d.emprendimiento_id::text, d.codigo || ' fue cancelado por la central.', d.id);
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
create function privado.c_confirmar_devolucion(x jsonb) returns text language plpgsql set search_path = '' as $$
declare d public.domicilios := privado.domicilio_asignado((x ->> 'domicilioId')::uuid);
begin
  perform privado.exigir(d.estado = 'devolucion_en_curso', 'El domicilio ' || d.codigo || ' no tiene una devolución en curso.');
  perform privado.exigir(x #>> '{prueba,tipo}' <> 'codigo', 'La devolución requiere foto o firma de quien recibe.');
  perform privado.exigir_prueba(d, x -> 'prueba');
  insert into public.pruebas values (d.id, 'devolucion', x #>> '{prueba,tipo}', x #>> '{prueba,valor}');
  perform privado.pasar(d.id, array['devolucion_en_curso'], 'devuelto');
  update public.cargos set anulado = true where domicilio_id = d.id;
  perform privado.cobrar(d.emprendimiento_id, 'devolucion', 'Devolución ' || d.codigo, d.devolucion_importe, d.id);
  perform privado.cerrar(d.id);
  perform privado.evento(d.id, 'Devuelto al emprendimiento');
  perform privado.avisar(d.emprendimiento_id::text, d.codigo || ': el producto fue devuelto.', d.id);
  perform privado.avisar('central', d.codigo || ': devolución terminada.', d.id);
  return null;
end $$;
create function privado.c_cancelar(x jsonb) returns text language plpgsql set search_path = '' as $$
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
  perform privado.pasar(d.id, array['solicitado', 'cotizado', 'aceptado', 'rechazado', 'asignado'], 'cancelado');
  update public.cargos set anulado = true where domicilio_id = d.id;
  perform privado.cobrar(d.emprendimiento_id, 'cancelacion', 'Cancelación ' || d.codigo, v, d.id);
  perform privado.cerrar(d.id);
  perform privado.evento(d.id, 'Cancelado', v_motivo);
  if v_movil is not null then perform privado.avisar(v_movil, d.codigo || ' fue cancelado.'); end if;
  perform privado.avisar(case when es_central then d.emprendimiento_id::text else 'central' end, d.codigo || ' fue cancelado: ' || v_motivo, d.id);
  return null;
end $$;

create function privado.c_enlace(x jsonb, renovar boolean) returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.actor(); d public.domicilios; hay boolean;
begin
  if u.rol = 'central' then perform privado.central('despacho'); d := privado.domicilio((x ->> 'domicilioId')::uuid);
  else d := privado.domicilio_propio((x ->> 'domicilioId')::uuid); end if;
  hay := exists (select 1 from public.enlaces where domicilio_id = d.id);
  if renovar then
    perform privado.exigir(hay and d.estado not in ('entregado', 'cancelado', 'devuelto'), 'Solo se renueva el enlace de un servicio activo.');
    update public.enlaces set token = gen_random_uuid()::text, revocado = false,
      vence = privado.ahora() + (select vigencia_enlace_horas from public.configuracion) * interval '1 hour' where domicilio_id = d.id;
  else
    perform privado.exigir(hay, 'El domicilio aún no tiene enlace.');
    update public.enlaces set revocado = true where domicilio_id = d.id;
  end if;
  perform privado.auditar('Enlace', d.codigo || ': enlace de seguimiento ' || case when renovar then 'renovado' else 'revocado' end);
  return null;
end $$;
create function privado.c_confirmar_recepcion(x jsonb) returns text language plpgsql set search_path = '' as $$
declare d public.domicilios;
begin
  select o.* into d from public.domicilios o join public.enlaces e on e.domicilio_id = o.id where e.token = x ->> 'token' and not e.revocado and e.vence >= privado.ahora();
  perform privado.exigir(d.id is not null, 'El enlace no es válido o venció.');
  perform privado.exigir(d.estado in ('recogido', 'entregado'), 'El domicilio aún no va en camino.');
  if d.recepcion_confirmada is not null then return null; end if;
  update public.domicilios set recepcion_confirmada = privado.ahora() where id = d.id;
  perform privado.evento(d.id, 'Recepción confirmada por el destinatario', '', false, 'Destinatario');
  perform privado.avisar(d.emprendimiento_id::text, d.codigo || ': el destinatario confirmó la recepción.', d.id);
  return null;
end $$;
create function privado.c_calificar(x jsonb) returns text language plpgsql set search_path = '' as $$
declare d public.domicilios := privado.domicilio_propio((x ->> 'domicilioId')::uuid); v numeric := (x ->> 'estrellas')::numeric;
begin
  perform privado.exigir(d.estado = 'entregado', 'Solo se califican servicios entregados.');
  perform privado.exigir(v = trunc(v) and v between 1 and 5, 'Elige entre 1 y 5 estrellas.');
  update public.domicilios set estrellas = v::int, comentario = privado.limpio(left(x ->> 'comentario', 500)), valorado = privado.ahora() where id = d.id;
  return null;
end $$;

-- --------------------------------------------------------------- Configuración
create function privado.c_guardar_zona(x jsonb) returns text language plpgsql set search_path = '' as $$
declare a public.usuarios := privado.central('configuracion'); z jsonb := x -> 'zona'; v_id uuid := (x ->> 'zonaId')::uuid; v_tarifa bigint; v_radio float8 := (z ->> 'radioKm')::float8;
begin
  perform privado.texto(z ->> 'nombre', 'El nombre de la zona');
  v_tarifa := privado.importe(z -> 'tarifa', 'La tarifa sugerida');
  perform privado.exigir(v_radio > 0 and v_radio <= 50, 'El radio debe estar entre 0 y 50 km.');
  if v_id is not null then
    update public.zonas set nombre = z ->> 'nombre', lat = (z ->> 'lat')::float8, lng = (z ->> 'lng')::float8, radio_km = v_radio, tarifa = v_tarifa, activa = (z ->> 'activa')::boolean where id = v_id;
    perform privado.exigir(found, 'La zona no existe.');
  else
    insert into public.zonas (nombre, lat, lng, radio_km, tarifa, activa) values (z ->> 'nombre', (z ->> 'lat')::float8, (z ->> 'lng')::float8, v_radio, v_tarifa, (z ->> 'activa')::boolean);
  end if;
  perform privado.auditar('Zona', (z ->> 'nombre') || ': ' || privado.pesos(v_tarifa) || ', ' || v_radio || ' km, ' || case when (z ->> 'activa')::boolean then 'activa' else 'inactiva' end);
  return null;
end $$;
create function privado.c_guardar_configuracion(x jsonb) returns text language plpgsql set search_path = '' as $$
declare a public.usuarios := privado.central('configuracion'); l numeric := (x ->> 'limitePorMovil')::numeric; c numeric := (x ->> 'vigenciaCotizacionMin')::numeric; e numeric := (x ->> 'vigenciaEnlaceHoras')::numeric;
begin
  perform privado.exigir(l = trunc(l) and l between 1 and 20, 'El límite por móvil debe estar entre 1 y 20.');
  perform privado.exigir(c = trunc(c) and c between 1 and 100000, 'La vigencia de la cotización no es válida.');
  perform privado.exigir(e = trunc(e) and e between 1 and 10000, 'La vigencia del enlace no es válida.');
  perform privado.exigir(x ->> 'abre' ~ '^\d\d:\d\d$' and x ->> 'cierra' ~ '^\d\d:\d\d$' and (x ->> 'abre') collate "C" < (x ->> 'cierra') collate "C", 'El horario no es válido.');
  update public.configuracion set limite_por_movil = l, vigencia_cotizacion_min = c, vigencia_enlace_horas = e, abre = x ->> 'abre', cierra = x ->> 'cierra' where unica;
  perform privado.auditar('Configuración', 'Límite ' || l || ', cotización ' || c || ' min, enlace ' || e || ' h, horario ' || (x ->> 'abre') || '–' || (x ->> 'cierra'));
  return null;
end $$;
create function privado.c_marcar_leidas() returns text language plpgsql set search_path = '' as $$
declare u public.usuarios := privado.actor();
begin
  update public.notificaciones set leida = true where not leida and para = case when u.rol = 'central' then 'central' else u.id::text end;
  return null;
end $$;

create function privado.despachar(tipo text, x jsonb) returns text language plpgsql set search_path = '' as $$
begin
  case tipo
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

-- DOMI: qué puede ver cada perfil. Equivale a src/dominio/consultas.ts.
-- La aplicación recibe un solo objeto con la forma del tipo Db, ya recortado.

create function privado.ventana() returns timestamptz language sql stable set search_path = '' as
$$ select privado.ahora() - interval '62 days' $$;

create function privado.j_ubicacion(u public.ubicaciones) returns jsonb language sql immutable set search_path = '' as $$
  select case when u.movil_id is null then null else jsonb_strip_nulls(jsonb_build_object('lat', u.lat, 'lng', u.lng, 'precision', u.precision_m,
    'capturada', privado.ms(u.capturada), 'recibida', privado.ms(u.recibida), 'rumbo', u.rumbo, 'simulada', u.simulada)) end
$$;
create function privado.j_usuario(u public.usuarios) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('id', u.id, 'usuario', u.usuario, 'nombre', u.nombre, 'correo', u.correo, 'telefono', u.telefono, 'rol', u.rol,
    'subrol', u.subrol, 'estado', u.estado, 'motivoEstado', u.motivo_estado, 'creado', privado.ms(u.creado)))
$$;
/* De otra persona solo se entrega lo necesario para llamarla. */
create function privado.j_contacto(u public.usuarios) returns jsonb language sql immutable set search_path = '' as
$$ select jsonb_build_object('id', u.id, 'nombre', '', 'correo', '', 'telefono', u.telefono, 'rol', u.rol, 'estado', u.estado, 'creado', 0) $$;

create function privado.j_movil(m public.moviles, completo boolean) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'codigo', m.codigo, 'disponible', m.disponible,
    'identificacion', case when completo then m.identificacion else '' end, 'placa', case when completo then m.placa else '' end,
    'documentos', case when completo then (select coalesce(jsonb_agg(jsonb_build_object('tipo', d.tipo, 'numero', d.numero, 'vence', privado.ms(d.vence), 'estado', d.estado) order by d.tipo), '[]')
      from public.documentos d where d.movil_id = m.id) else '[]' end)
$$;
create function privado.j_emprendimiento(e public.emprendimientos, completo boolean) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'nombre', e.nombre, 'punto', jsonb_build_object('direccion', e.direccion, 'lat', e.lat, 'lng', e.lng),
      'direcciones', case when completo then (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'etiqueta', d.etiqueta, 'direccion', d.direccion, 'lat', d.lat, 'lng', d.lng) order by d.n), '[]')
        from public.direcciones d where d.emprendimiento_id = e.id) else '[]' end)
    || coalesce((select jsonb_build_object('acuerdo', jsonb_build_object('mensualidad', a.mensualidad, 'comisionPct', a.comision_pct, 'baseComision', a.base_comision,
        'activo', a.activo, 'vigenteDesde', privado.ms(a.vigente_desde))) from public.acuerdos a where completo and a.emprendimiento_id = e.id), '{}')
$$;
/* El código de entrega nunca sale por aquí: solo lo ve el destinatario en su enlace. */
create function privado.j_domicilio(d public.domicilios, para text) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('id', d.id, 'codigo', d.codigo, 'emprendimientoId', d.emprendimiento_id, 'referencia', d.referencia, 'producto', d.producto,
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

/* Domicilios que alcanza a ver un usuario: la central todos, el negocio los suyos y el móvil solo los que lleva. */
create function privado.visibles(u public.usuarios) returns uuid[] language sql stable set search_path = '' as $$
  select coalesce(array_agg(d.id), '{}') from public.domicilios d
  where u.estado = 'aprobada' and (d.cerrado is null or d.cerrado > privado.ventana()) and case u.rol
    when 'central' then true
    when 'emprendimiento' then d.emprendimiento_id = u.id
    else exists (select 1 from public.asignaciones a where a.domicilio_id = d.id and a.movil_id = u.id and a.cerrada is null) end
$$;
create function privado.puede_ubicar(u public.usuarios, m uuid) returns boolean language sql stable set search_path = '' as $$
  select u.estado = 'aprobada' and case u.rol when 'central' then true when 'movil' then m = u.id
    else exists (select 1 from public.asignaciones a join public.domicilios d on d.id = a.domicilio_id where a.movil_id = m and a.cerrada is null and d.emprendimiento_id = u.id) end
$$;
create function privado.ubicaciones(u public.usuarios) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(b.movil_id, privado.j_ubicacion(b)), '{}') from public.ubicaciones b where privado.puede_ubicar(u, b.movil_id)
$$;

create function privado.leer() returns jsonb language plpgsql stable set search_path = '' as $$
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
      from public.cargos c where (c.domicilio_id = any (v) and (u.rol <> 'movil' or c.deudor = 'destinatario'))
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
      'ofertables', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'codigo', d.codigo,
          'zona', coalesce((select z.nombre from public.zonas z where z.id = privado.zona_de(d.recogida_lat, d.recogida_lng)), 'Sin zona') || ' → ' || (select z.nombre from public.zonas z where z.id = d.zona_id),
          'distanciaKm', privado.distancia_km(d.recogida_lat, d.recogida_lng, d.entrega_lat, d.entrega_lng),
          'tarifa', (select c.importe from public.cotizaciones c where c.domicilio_id = d.id order by c.version desc limit 1),
          'ofertado', exists (select 1 from public.ofertas o where o.domicilio_id = d.id and o.movil_id = u.id)) order by d.n), '[]')
        from public.domicilios d where u.rol = 'movil' and d.estado = 'aceptado'),
      -- Historial del móvil sin datos personales (RF10).
      'historial', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'domicilioId', d.id, 'codigo', d.codigo, 'estado', d.estado, 'zona', (select z.nombre from public.zonas z where z.id = d.zona_id),
          'cerrada', privado.ms(a.cerrada), 'recaudado', (select coalesce(sum(p.importe), 0) from public.pagos p where p.domicilio_id = d.id and p.movil_id = u.id and p.estado <> 'rechazado')) order by a.cerrada desc, a.n), '[]')
        from public.asignaciones a join public.domicilios d on d.id = a.domicilio_id where u.rol = 'movil' and a.movil_id = u.id and a.cerrada > privado.ventana())));
end $$;

/* Seguimiento por enlace: solo datos mínimos, o null si el enlace no es válido. */
create function privado.vista_publica(p_token text) returns jsonb language plpgsql stable set search_path = '' as $$
declare d public.domicilios; m uuid; en_camino boolean;
begin
  select o.* into d from public.domicilios o join public.enlaces e on e.domicilio_id = o.id where e.token = p_token and not e.revocado and e.vence >= privado.ahora();
  if d.id is null then return null; end if;
  m := (privado.vigente(d.id)).movil_id;
  en_camino := d.estado = 'recogido';
  return jsonb_build_object('codigo', d.codigo, 'negocio', (select nombre from public.emprendimientos where id = d.emprendimiento_id),
    'telefonoNegocio', (select telefono from public.usuarios where id = d.emprendimiento_id),
    'telefonoCentral', coalesce((select telefono from public.usuarios where rol = 'central' and estado = 'aprobada' and subrol <> 'caja' order by subrol = 'despacho' desc, n limit 1), ''),
    'estado', d.estado, 'saldo', privado.saldo_destinatario(d.id), 'entrega', jsonb_build_object('direccion', d.entrega_direccion, 'lat', d.entrega_lat, 'lng', d.entrega_lng),
    'codigoEntrega', case when en_camino or d.estado = 'asignado' then d.codigo_entrega end,
    'ubicacion', case when en_camino then (select privado.j_ubicacion(b) from public.ubicaciones b where b.movil_id = m) end,
    'movil', case when m is not null then privado.nombre_movil(m) end, 'recepcionConfirmada', d.recepcion_confirmada is not null);
end $$;

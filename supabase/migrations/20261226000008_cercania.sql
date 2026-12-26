/* Antes de postularse, el móvil ve a cuánto está de la recogida, sin dirección ni punto exacto (RF09, RO11).
   Es en línea recta desde su última ubicación, redondeada a 100 m. Null: aún no la comparte. */
create function privado.ofertables(u public.usuarios) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'codigo', d.codigo,
      'zona', coalesce((select z.nombre from public.zonas z where z.id = privado.zona_de(d.recogida_lat, d.recogida_lng)), 'Sin zona') || ' → ' || (select z.nombre from public.zonas z where z.id = d.zona_id),
      'distanciaKm', privado.distancia_km(d.recogida_lat, d.recogida_lng, d.entrega_lat, d.entrega_lng),
      'aRecogidaKm', (select round(privado.distancia_km(b.lat, b.lng, d.recogida_lat, d.recogida_lng)::numeric, 1) from public.ubicaciones b where b.movil_id = u.id),
      'tarifa', (select c.importe from public.cotizaciones c where c.domicilio_id = d.id order by c.version desc limit 1),
      'ofertado', exists (select 1 from public.ofertas o where o.domicilio_id = d.id and o.movil_id = u.id)) order by d.n), '[]')
    from public.domicilios d where u.rol = 'movil' and d.estado = 'aceptado'
$$;
revoke execute on function privado.ofertables(public.usuarios) from public;

/* Igual que antes, con los servicios disponibles leídos de la función de arriba. */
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
      'ofertables', privado.ofertables(u),
      -- Historial del móvil sin datos personales (RF10).
      'historial', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'domicilioId', d.id, 'codigo', d.codigo, 'estado', d.estado, 'zona', (select z.nombre from public.zonas z where z.id = d.zona_id),
          'cerrada', privado.ms(a.cerrada), 'recaudado', (select coalesce(sum(p.importe), 0) from public.pagos p where p.domicilio_id = d.id and p.movil_id = u.id and p.estado <> 'rechazado')) order by a.cerrada desc, a.n), '[]')
        from public.asignaciones a join public.domicilios d on d.id = a.domicilio_id where u.rol = 'movil' and a.movil_id = u.id and a.cerrada > privado.ventana())));
end $$;

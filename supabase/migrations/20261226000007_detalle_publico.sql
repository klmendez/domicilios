-- El destinatario ve con su enlace en qué se compone lo que paga y cuándo ocurrió cada paso.
-- Solo se agregan datos: quien aún use la versión anterior de la aplicación no nota el cambio.
create or replace function privado.vista_publica(p_token text) returns jsonb language plpgsql stable set search_path = '' as $$
declare d public.domicilios; m uuid; en_camino boolean; saldo bigint; producto bigint; total bigint;
begin
  select o.* into d from public.domicilios o join public.enlaces e on e.domicilio_id = o.id where e.token = p_token and not e.revocado and e.vence >= privado.ahora();
  if d.id is null then return null; end if;
  m := (privado.vigente(d.id)).movil_id;
  en_camino := d.estado = 'recogido';
  saldo := privado.saldo_destinatario(d.id);
  select coalesce(sum(c.importe) filter (where c.concepto = 'producto'), 0), coalesce(sum(c.importe), 0) into producto, total
    from public.cargos c where c.domicilio_id = d.id and c.deudor = 'destinatario' and not c.anulado;
  return jsonb_build_object('codigo', d.codigo, 'negocio', (select nombre from public.emprendimientos where id = d.emprendimiento_id),
    'telefonoNegocio', (select telefono from public.usuarios where id = d.emprendimiento_id),
    'telefonoCentral', coalesce((select telefono from public.usuarios where rol = 'central' and estado = 'aprobada' and subrol <> 'caja' order by subrol = 'despacho' desc, n limit 1), ''),
    'estado', d.estado, 'saldo', saldo, 'entrega', jsonb_build_object('direccion', d.entrega_direccion, 'lat', d.entrega_lat, 'lng', d.entrega_lng),
    'codigoEntrega', case when en_camino or d.estado = 'asignado' then d.codigo_entrega end,
    'ubicacion', case when en_camino then (select privado.j_ubicacion(b) from public.ubicaciones b where b.movil_id = m) end,
    'movil', case when m is not null then privado.nombre_movil(m) end, 'recepcionConfirmada', d.recepcion_confirmada is not null,
    'cobro', jsonb_build_object('producto', producto, 'domicilio', total - producto, 'pagado', total - saldo),
    'hitos', (select coalesce(jsonb_agg(jsonb_build_object('titulo', e.titulo, 'fecha', privado.ms(e.fecha)) order by e.n), '[]')
      from public.eventos e where e.domicilio_id = d.id and e.titulo in ('Solicitado', 'Asignado', 'Recogido', 'Entregado', 'Cancelado')));
end $$;

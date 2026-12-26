-- DOMI: las únicas puertas de entrada. Todo lo demás está cerrado para la aplicación.

-- Se entra con usuario y contraseña. Supabase identifica las cuentas por correo, así que
-- cada usuario recibe uno interno que no existe en internet; el correo real queda en public.usuarios.
create function privado.correo_interno(u text) returns text language sql immutable set search_path = '' as $$ select u || '@usuarios.domi.invalid' $$;

create function privado.exigir_clave(clave text) returns void language plpgsql set search_path = '' as $$
begin
  perform privado.exigir(length(clave) >= 6, 'La contraseña debe tener al menos 6 caracteres.');
  perform privado.exigir(octet_length(clave) <= 72, 'La contraseña es demasiado larga.');
end $$;
create function privado.crear_acceso(p_usuario text, clave text) returns uuid language plpgsql set search_path = '' as $$
declare v_id uuid := gen_random_uuid(); v_correo text := privado.correo_interno(p_usuario);
begin
  perform privado.exigir(p_usuario ~ '^[a-z0-9][a-z0-9._-]{2,29}$', 'El usuario debe tener entre 3 y 30 letras o números, sin espacios ni tildes.');
  perform privado.exigir_clave(clave);
  perform privado.exigir(not exists (select 1 from public.usuarios where usuario = p_usuario), 'Ese usuario ya existe. Elige otro.');
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_correo, extensions.crypt(clave, extensions.gen_salt('bf', 10)), now(),
      '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text, 'email', jsonb_build_object('sub', v_id::text, 'email', v_correo, 'email_verified', true), now(), now(), now());
  return v_id;
end $$;
create function privado.fijar_clave(p_id uuid, clave text) returns void language plpgsql set search_path = '' as $$
begin
  perform privado.exigir_clave(clave);
  update auth.users set encrypted_password = extensions.crypt(clave, extensions.gen_salt('bf', 10)), updated_at = now() where id = p_id;
end $$;
/* Avisa a las pantallas abiertas que hay algo nuevo. El mensaje va vacío: cada una vuelve a leer lo suyo. */
create function privado.anunciar(evento text) returns void language sql set search_path = '' as $$ select realtime.send('{}'::jsonb, evento, 'domi', true) $$;

-- -------------------------------------------------------------- Con sesión
create function public.ejecutar(id text, tipo text, datos jsonb, capturado bigint default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v text; previo public.procesados; v_id text := id; v_tipo text := tipo;
begin
  perform privado.exigir(length(v_id) between 8 and 64, 'La acción no es válida.');
  perform privado.exigir(octet_length(datos::text) < 3000000, 'La imagen es demasiado grande.');
  if v_tipo = 'enviarUbicacion' then
    v := privado.despachar(v_tipo, datos);
    perform privado.anunciar('ubicacion');
    return v;
  end if;
  -- Un comando a la vez, como en la demo: así dos personas nunca pisan el mismo dinero o servicio.
  perform pg_advisory_xact_lock(20261226);
  select * into previo from public.procesados p where p.id = v_id;
  if found then
    perform privado.exigir(previo.actor is not distinct from auth.uid(), 'La acción no es válida.');
    return previo.resultado;
  end if;
  perform set_config('domi.capturado', coalesce(capturado::text, ''), true);
  v := privado.despachar(v_tipo, datos);
  insert into public.procesados values (v_id, auth.uid(), v, privado.ahora());
  perform privado.anunciar('cambio');
  return v;
end $$;

create function public.leer() returns jsonb language sql stable security definer set search_path = '' as $$ select privado.leer() $$;
create function public.ubicaciones() returns jsonb language sql stable security definer set search_path = '' as
$$ select coalesce((select privado.ubicaciones(u) from public.usuarios u where u.id = auth.uid()), '{}') $$;
create function public.ver_prueba(domicilio uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u public.usuarios := privado.actor();
begin
  return (select jsonb_build_object('tipo', p.tipo, 'valor', case p.tipo when 'codigo' then '' else p.valor end) from public.pruebas p join public.domicilios d on d.id = p.domicilio_id
    where d.id = domicilio and (u.rol = 'central' or (u.rol = 'emprendimiento' and d.emprendimiento_id = u.id)) order by p.momento = 'entrega' desc limit 1);
end $$;
create function public.cambiar_mi_clave(actual text, nueva text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exigir(auth.uid() is not null, 'Inicia sesión para continuar.');
  perform privado.exigir((select encrypted_password = extensions.crypt(actual, encrypted_password) from auth.users where id = auth.uid()), 'La contraseña actual no es correcta.');
  perform privado.fijar_clave(auth.uid(), nueva);
end $$;
/* Sin correo de recuperación, la administración pone una clave nueva a quien la olvidó y cierra sus sesiones. */
create function public.restablecer_clave(usuario_id uuid, nueva text) returns void language plpgsql security definer set search_path = '' as $$
declare a public.usuarios := privado.central('cuentas'); u public.usuarios;
begin
  select * into u from public.usuarios where id = usuario_id;
  perform privado.exigir(u.id is not null, 'La cuenta no existe.');
  perform privado.exigir(u.id <> a.id, 'Cambia tu contraseña desde el menú de tu cuenta.');
  perform privado.fijar_clave(u.id, nueva);
  delete from auth.sessions where user_id = u.id;
  perform privado.auditar('Contraseña', u.nombre || ': contraseña restablecida');
end $$;
create function public.crear_cuenta_central(usuario text, clave text, nombre text, correo text, telefono text, subrol text) returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.usuarios := privado.central('cuentas'); v_correo text := lower(privado.limpio(correo)); v_nombre text := privado.texto(nombre, 'El nombre'); v_id uuid; v_subrol text := subrol; v_usuario text := lower(privado.limpio(usuario));
begin
  perform privado.exigir(v_correo ~ '^\S+@\S+\.\S+$', 'Escribe un correo válido.');
  perform privado.exigir(not exists (select 1 from public.usuarios u where u.correo = v_correo), 'Ya existe una cuenta con ese correo.');
  perform privado.exigir(v_subrol in ('administracion', 'despacho', 'caja'), 'Elige los permisos de la cuenta.');
  v_id := privado.crear_acceso(v_usuario, clave);
  insert into public.usuarios (id, usuario, nombre, correo, telefono, rol, subrol, estado, creado)
    values (v_id, v_usuario, v_nombre, v_correo, privado.limpio(telefono), 'central', v_subrol, 'aprobada', privado.ahora());
  perform privado.auditar('Cuenta', v_nombre || ': cuenta de la central creada (' || v_subrol || ')');
  perform privado.anunciar('cambio');
  return v_id;
end $$;

-- -------------------------------------------------------------- Sin sesión
create function public.registrar_cuenta(usuario text, clave text, datos jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v text; v_usuario text := lower(privado.limpio(usuario));
begin
  perform pg_advisory_xact_lock(20261226);
  perform privado.exigir(octet_length(datos::text) < 10000, 'Los datos son demasiado largos.');
  perform privado.exigir((select count(*) < 100 from public.usuarios where estado = 'pendiente'), 'Hay demasiadas solicitudes en espera. Llama a la central.');
  v_id := privado.crear_acceso(v_usuario, clave);
  v := privado.c_registrar_cuenta(datos, v_id, v_usuario);
  perform privado.anunciar('cambio');
  return v;
end $$;
/* Permite entrar escribiendo el correo en vez del usuario. */
create function public.usuario_de(correo text) returns text language sql stable security definer set search_path = '' as
$$ select u.usuario from public.usuarios u where u.correo = lower(btrim($1)) $$;
create function public.seguimiento(token text) returns jsonb language sql stable security definer set search_path = '' as $$ select privado.vista_publica(token) $$;
create function public.confirmar_recepcion(token text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(20261226);
  perform privado.c_confirmar_recepcion(jsonb_build_object('token', token));
  perform privado.anunciar('cambio');
end $$;

-- ---------------------------------------------------------------- Permisos
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema privado from public;
grant execute on function public.leer(), public.registrar_cuenta(text, text, jsonb), public.usuario_de(text), public.seguimiento(text), public.confirmar_recepcion(text) to anon, authenticated;
grant execute on function public.ejecutar(text, text, jsonb, bigint), public.ubicaciones(), public.ver_prueba(uuid), public.cambiar_mi_clave(text, text),
  public.restablecer_clave(uuid, text), public.crear_cuenta_central(text, text, text, text, text, text) to authenticated;

-- Solo quien inició sesión escucha los avisos, y nadie puede enviarlos desde la aplicación.
create policy "domi: escuchar cambios" on realtime.messages for select to authenticated using (realtime.topic() = 'domi' and extension = 'broadcast');

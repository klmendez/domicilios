-- Enlaces cortos de Google Maps: el navegador no puede saber a dónde llevan, el servidor sí.
-- En el PostgreSQL local de las pruebas no existe esta extensión: allí se simula.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'http') then create extension if not exists http with schema extensions; end if;
end $$;

/* Devuelve la dirección larga a la que apunta un enlace corto. Hace una sola consulta, sin seguir la
   redirección, y solo a los dos dominios de Google: no sirve para llegar a ninguna otra parte. */
create function public.abrir_enlace_mapa(enlace text) returns text language plpgsql security definer set search_path = '' as $$
declare v_destino text; v_estado int; v_libre boolean := false; i int;
begin
  perform privado.exigir(coalesce(enlace, '') ~ '^https://(maps\.app\.goo\.gl|goo\.gl/maps)/[A-Za-z0-9_-]{5,60}$', 'Ese enlace no es de Google Maps.');
  -- Pocas consultas a la vez, y menos sin sesión: nadie puede ocupar el servidor con esto.
  for i in 1 .. case when auth.uid() is null then 2 else 4 end loop
    v_libre := pg_try_advisory_xact_lock(case when auth.uid() is null then 20261227 else 20261228 end, i);
    exit when v_libre;
  end loop;
  perform privado.exigir(v_libre, 'Hay muchas búsquedas en este momento. Inténtalo de nuevo.');
  begin
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '2300');
    select r.status, (select h.value from unnest(r.headers) h where lower(h.field) = 'location' limit 1) into v_estado, v_destino from extensions.http_head(enlace) r;
  exception when others then
    raise exception 'Google Maps no respondió. Inténtalo de nuevo o marca el punto en el mapa.' using errcode = 'P0001';
  end;
  perform privado.exigir(v_estado <> 404, 'Ese enlace no existe. Cópialo de nuevo desde Google Maps.');
  perform privado.exigir(coalesce(v_destino, '') ~ '^https://((www|maps)\.)?google\.[a-z]{2,3}(\.[a-z]{2})?/' and length(v_destino) < 8000, 'No se pudo leer ese enlace. Marca el punto en el mapa.');
  return v_destino;
end $$;
revoke execute on function public.abrir_enlace_mapa(text) from public, anon, authenticated;
grant execute on function public.abrir_enlace_mapa(text) to anon, authenticated;

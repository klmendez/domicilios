-- Al cambiar la propia contraseña se cierran las demás sesiones: quien hubiera entrado con la anterior queda fuera.
create or replace function public.cambiar_mi_clave(actual text, nueva text) returns void language plpgsql security definer set search_path = '' as $$
declare v_sesion text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id';
begin
  perform privado.exigir(auth.uid() is not null, 'Inicia sesión para continuar.');
  perform privado.exigir((select encrypted_password = extensions.crypt(actual, encrypted_password) from auth.users where id = auth.uid()), 'La contraseña actual no es correcta.');
  perform privado.exigir(actual <> nueva, 'La contraseña nueva debe ser distinta de la actual.');
  perform privado.fijar_clave(auth.uid(), nueva);
  delete from auth.sessions where user_id = auth.uid() and id::text is distinct from v_sesion;
end $$;

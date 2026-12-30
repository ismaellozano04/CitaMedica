-- Clave de recuperación de familia.
-- La contraseña de la familia se cifra con una clave de recuperación en el
-- dispositivo. Aquí solo se guarda el sobre cifrado (ciphertext): el servidor
-- nunca ve la contraseña ni la clave de recuperación.

alter table public.families
  add column if not exists recovery_envelope text;

create or replace function public.set_family_recovery_envelope(
  p_family_id uuid,
  p_envelope text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if auth.uid() is null or not public.is_family_admin(p_family_id) then
    raise exception 'Family owner access required' using errcode = '42501';
  end if;

  update public.families
    set recovery_envelope = p_envelope
    where id = p_family_id;
end;
$$;

revoke all on function public.set_family_recovery_envelope(uuid, text) from public, anon;
grant execute on function public.set_family_recovery_envelope(uuid, text) to authenticated;

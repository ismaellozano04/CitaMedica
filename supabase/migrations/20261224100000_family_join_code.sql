-- Código de familia: el propietario genera un código y cualquier cuenta que lo tenga puede unirse.
-- Solo se guarda el hash del código. Abrir la familia sigue requiriendo su frase de cifrado.

alter table public.families
  add column if not exists join_code_hash text;

alter table public.families
  drop constraint if exists families_join_code_hash_format;
alter table public.families
  add constraint families_join_code_hash_format
  check (join_code_hash is null or join_code_hash ~ '^[0-9a-f]{64}$');

create unique index if not exists families_join_code_hash_key
  on public.families (join_code_hash)
  where join_code_hash is not null;

-- Nadie puede leer el hash del código desde la API; solo las funciones de abajo lo usan.
revoke select on public.families from authenticated;
grant select (id, name, created_by, created_at) on public.families to authenticated;

create or replace function public.set_family_join_code(p_family_id uuid, p_code_hash text)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if not public.is_family_admin(p_family_id) then
    raise exception 'Family administrator access required' using errcode = '42501';
  end if;
  if p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid join code hash' using errcode = '22023';
  end if;

  update public.families f
  set join_code_hash = p_code_hash
  where f.id = p_family_id;
end;
$$;

create or replace function public.join_family_with_code(p_code_hash text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  target_family_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid family code' using errcode = '42501';
  end if;

  select f.id
  into target_family_id
  from public.families f
  where f.join_code_hash = p_code_hash;

  if target_family_id is null then
    raise exception 'Invalid family code' using errcode = '42501';
  end if;

  insert into public.family_memberships (family_id, user_id, role)
  values (target_family_id, auth.uid(), 'member')
  on conflict (family_id, user_id) do nothing;

  return target_family_id;
end;
$$;

revoke all on function public.set_family_join_code(uuid, text) from public, anon, authenticated;
revoke all on function public.join_family_with_code(text) from public, anon, authenticated;
grant execute on function public.set_family_join_code(uuid, text) to authenticated;
grant execute on function public.join_family_with_code(text) to authenticated;

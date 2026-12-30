-- Rol «solo ver» (viewer) para niños y niñas que consultan la agenda familiar.
--
-- Reglas del servidor:
-- - owner  (administrador): adulto 18+. Crea la familia, invita, quita miembros y puede pagar.
-- - member (miembro adulto): ve y edita. Confirmar la edad mínima de la app (14 en España).
-- - viewer (solo ver): puede leer la bóveda, pero NUNCA guardar cambios. save_family_vault lo rechaza.
--
-- Migración NO destructiva: las invitaciones y miembros existentes siguen igual.

-- 1) Roles permitidos
alter table public.family_memberships drop constraint if exists family_memberships_role_check;
alter table public.family_memberships
  add constraint family_memberships_role_check check (role in ('owner', 'member', 'viewer'));

alter table public.family_invites
  add column if not exists invited_role text not null default 'member';
alter table public.family_invites drop constraint if exists family_invites_invited_role_check;
alter table public.family_invites
  add constraint family_invites_invited_role_check check (invited_role in ('member', 'viewer'));

-- 2) Invitar eligiendo el rol (la firma nueva sustituye a la anterior)
drop function if exists public.issue_family_invite(uuid, text, text, timestamptz);

create or replace function public.issue_family_invite(
  p_family_id uuid,
  p_invited_email text,
  p_token_hash text,
  p_expires_at timestamptz,
  p_role text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  invite_id uuid;
begin
  if auth.uid() is null or not public.is_family_admin(p_family_id) then
    raise exception 'Family administrator access required' using errcode = '42501';
  end if;
  if char_length(btrim(p_invited_email)) not between 3 and 320
    or p_invited_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'A valid invitation email is required' using errcode = '22023';
  end if;
  if p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid invitation token hash' using errcode = '22023';
  end if;
  if p_expires_at <= now() or p_expires_at > now() + interval '30 days' then
    raise exception 'Invitation expiry must be within the next 30 days' using errcode = '22023';
  end if;
  if p_role not in ('member', 'viewer') then
    raise exception 'Invalid invitation role' using errcode = '22023';
  end if;

  insert into public.family_invites (
    family_id, invited_email, token_hash, created_by, expires_at, invited_role
  )
  values (
    p_family_id, lower(btrim(p_invited_email)), p_token_hash, auth.uid(), p_expires_at, p_role
  )
  returning id into invite_id;

  return invite_id;
end;
$$;

revoke all on function public.issue_family_invite(uuid, text, text, timestamptz, text) from public, anon;
grant execute on function public.issue_family_invite(uuid, text, text, timestamptz, text) to authenticated;

-- 3) Aceptar la invitación con el rol que eligió quien invita
create or replace function public.accept_family_invite(p_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  invite_record public.family_invites%rowtype;
  current_user_id uuid := auth.uid();
  current_email text;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid invitation token' using errcode = '22023';
  end if;

  select lower(auth_user.email)
  into current_email
  from auth.users auth_user
  where auth_user.id = current_user_id;

  select *
  into invite_record
  from public.family_invites invite
  where invite.token_hash = p_token_hash
    and invite.accepted_at is null
    and invite.expires_at > now()
    and lower(invite.invited_email) = current_email
  for update;

  if not found then
    raise exception 'Invitation is invalid, expired, or for another account'
      using errcode = '42501';
  end if;

  insert into public.family_memberships (family_id, user_id, role)
  values (invite_record.family_id, current_user_id, invite_record.invited_role)
  on conflict (family_id, user_id) do nothing;

  update public.family_invites
  set accepted_by = current_user_id,
      accepted_at = now()
  where id = invite_record.id;

  return invite_record.family_id;
end;
$$;

-- 4) Guardar la bóveda: los miembros «solo ver» no pueden escribir nunca
create or replace function public.save_family_vault(
  p_family_id uuid,
  p_cipher_payload text,
  p_expected_revision bigint
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  new_revision bigint;
begin
  if auth.uid() is null or not public.is_family_member(p_family_id) then
    raise exception 'Family access denied' using errcode = '42501';
  end if;
  if exists (
    select 1
    from public.family_memberships membership
    where membership.family_id = p_family_id
      and membership.user_id = auth.uid()
      and membership.role = 'viewer'
  ) then
    raise exception 'Read-only family member cannot save changes' using errcode = '42501';
  end if;
  if char_length(p_cipher_payload) not between 1 and 5000000 then
    raise exception 'Encrypted family data is missing or too large' using errcode = '22023';
  end if;

  update public.family_vaults
  set cipher_payload = p_cipher_payload,
      revision = revision + 1,
      updated_at = now(),
      updated_by = auth.uid()
  where family_id = p_family_id
    and revision = p_expected_revision
  returning revision into new_revision;

  if new_revision is null then
    raise exception 'Family data changed on another device; reload before saving'
      using errcode = '40001';
  end if;

  return new_revision;
end;
$$;

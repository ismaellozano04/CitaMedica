create table if not exists public.families (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.family_memberships (
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (family_id, user_id)
);

create table if not exists public.family_vaults (
  family_id uuid primary key references public.families(id) on delete cascade,
  cipher_payload text not null,
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid not null references auth.users(id) on delete restrict,
  check (char_length(cipher_payload) between 1 and 5000000)
);

create table if not exists public.family_invites (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  invited_email text not null check (char_length(btrim(invited_email)) between 3 and 320),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  check (expires_at > created_at),
  check ((accepted_by is null) = (accepted_at is null))
);

create index if not exists family_memberships_user_id_idx
  on public.family_memberships (user_id);
create index if not exists family_invites_family_id_idx
  on public.family_invites (family_id);

create or replace function public.is_family_member(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from public.family_memberships membership
    where membership.family_id = p_family_id
      and membership.user_id = auth.uid()
  );
$$;

create or replace function public.is_family_admin(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from public.family_memberships membership
    where membership.family_id = p_family_id
      and membership.user_id = auth.uid()
      and membership.role = 'owner'
  );
$$;

create or replace function public.create_family_with_vault(
  p_name text,
  p_cipher_payload text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  new_family_id uuid := pg_catalog.gen_random_uuid();
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if char_length(btrim(p_name)) not between 1 and 80 then
    raise exception 'Family name must be between 1 and 80 characters' using errcode = '22023';
  end if;
  if char_length(p_cipher_payload) not between 1 and 5000000 then
    raise exception 'Encrypted family data is missing or too large' using errcode = '22023';
  end if;

  insert into public.families (id, name, created_by)
  values (new_family_id, btrim(p_name), current_user_id);

  insert into public.family_memberships (family_id, user_id, role)
  values (new_family_id, current_user_id, 'owner');

  insert into public.family_vaults (family_id, cipher_payload, updated_by)
  values (new_family_id, p_cipher_payload, current_user_id);

  return new_family_id;
end;
$$;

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

create or replace function public.issue_family_invite(
  p_family_id uuid,
  p_invited_email text,
  p_token_hash text,
  p_expires_at timestamptz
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

  insert into public.family_invites (
    family_id, invited_email, token_hash, created_by, expires_at
  )
  values (
    p_family_id, lower(btrim(p_invited_email)), p_token_hash, auth.uid(), p_expires_at
  )
  returning id into invite_id;

  return invite_id;
end;
$$;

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
  values (invite_record.family_id, current_user_id, 'member')
  on conflict (family_id, user_id) do nothing;

  update public.family_invites
  set accepted_by = current_user_id,
      accepted_at = now()
  where id = invite_record.id;

  return invite_record.family_id;
end;
$$;

alter table public.families enable row level security;
alter table public.family_memberships enable row level security;
alter table public.family_vaults enable row level security;
alter table public.family_invites enable row level security;
grant usage on schema public to authenticated;

drop policy if exists families_read_by_member on public.families;
create policy families_read_by_member
  on public.families for select to authenticated
  using (public.is_family_member(id));

drop policy if exists memberships_read_by_family_member on public.family_memberships;
create policy memberships_read_by_family_member
  on public.family_memberships for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists vault_read_by_family_member on public.family_vaults;
create policy vault_read_by_family_member
  on public.family_vaults for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists invites_read_by_family_owner on public.family_invites;
create policy invites_read_by_family_owner
  on public.family_invites for select to authenticated
  using (public.is_family_admin(family_id));

revoke all on public.families from anon, authenticated;
revoke all on public.family_memberships from anon, authenticated;
revoke all on public.family_vaults from anon, authenticated;
revoke all on public.family_invites from anon, authenticated;
grant select on public.families to authenticated;
grant select on public.family_memberships to authenticated;
grant select on public.family_vaults to authenticated;
grant select on public.family_invites to authenticated;

revoke all on function public.is_family_member(uuid) from public, anon, authenticated;
revoke all on function public.is_family_admin(uuid) from public, anon, authenticated;
revoke all on function public.create_family_with_vault(text, text) from public, anon, authenticated;
revoke all on function public.save_family_vault(uuid, text, bigint) from public, anon, authenticated;
revoke all on function public.issue_family_invite(uuid, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.accept_family_invite(text) from public, anon, authenticated;
grant execute on function public.is_family_member(uuid) to authenticated;
grant execute on function public.is_family_admin(uuid) to authenticated;
grant execute on function public.create_family_with_vault(text, text) to authenticated;
grant execute on function public.save_family_vault(uuid, text, bigint) to authenticated;
grant execute on function public.issue_family_invite(uuid, text, text, timestamptz) to authenticated;
grant execute on function public.accept_family_invite(text) to authenticated;

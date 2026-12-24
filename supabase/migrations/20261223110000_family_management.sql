-- Gestión de familias: listar miembros, quitar miembros y cancelar invitaciones.
-- Todas las funciones comprueban auth.uid() y el rol antes de actuar.

create or replace function public.list_family_members(p_family_id uuid)
returns table (
  member_user_id uuid,
  member_role text,
  member_email text,
  member_joined_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if not public.is_family_member(p_family_id) then
    raise exception 'Family access denied' using errcode = '42501';
  end if;

  return query
    select m.user_id, m.role, lower(u.email)::text, m.joined_at
    from public.family_memberships m
    join auth.users u on u.id = m.user_id
    where m.family_id = p_family_id
    order by case when m.role = 'owner' then 0 else 1 end, m.joined_at;
end;
$$;

create or replace function public.remove_family_member(p_family_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  target_role text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if not public.is_family_admin(p_family_id) then
    raise exception 'Family administrator access required' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Use leave_family to leave the family' using errcode = '22023';
  end if;

  select m.role
  into target_role
  from public.family_memberships m
  where m.family_id = p_family_id
    and m.user_id = p_user_id;

  if target_role is null then
    raise exception 'Member not found' using errcode = 'P0002';
  end if;
  if target_role = 'owner' then
    raise exception 'The owner cannot be removed' using errcode = '22023';
  end if;

  delete from public.family_memberships m
  where m.family_id = p_family_id
    and m.user_id = p_user_id;
end;
$$;

create or replace function public.cancel_family_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  invite_family_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select i.family_id
  into invite_family_id
  from public.family_invites i
  where i.id = p_invite_id
    and i.accepted_at is null;

  if invite_family_id is null then
    raise exception 'Invitation not found or already used' using errcode = 'P0002';
  end if;
  if not public.is_family_admin(invite_family_id) then
    raise exception 'Family administrator access required' using errcode = '42501';
  end if;

  delete from public.family_invites i
  where i.id = p_invite_id;
end;
$$;

revoke all on function public.list_family_members(uuid) from public, anon, authenticated;
revoke all on function public.remove_family_member(uuid, uuid) from public, anon, authenticated;
revoke all on function public.cancel_family_invite(uuid) from public, anon, authenticated;
grant execute on function public.list_family_members(uuid) to authenticated;
grant execute on function public.remove_family_member(uuid, uuid) to authenticated;
grant execute on function public.cancel_family_invite(uuid) to authenticated;

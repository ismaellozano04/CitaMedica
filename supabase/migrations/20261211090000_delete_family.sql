create or replace function public.delete_family(p_family_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if auth.uid() is null or not public.is_family_admin(p_family_id) then
    raise exception 'Family owner access required'
      using errcode = '42501';
  end if;

  delete from public.families
  where id = p_family_id;
end;
$$;

revoke all on function public.delete_family(uuid) from public, anon, authenticated;
grant execute on function public.delete_family(uuid) to authenticated;

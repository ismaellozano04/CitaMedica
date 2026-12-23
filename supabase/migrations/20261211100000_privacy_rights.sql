create table if not exists public.gdpr_consent_records (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  terms_accepted boolean not null,
  health_data_accepted boolean not null,
  privacy_version text not null check (char_length(privacy_version) between 1 and 40),
  accepted_at timestamptz not null default now(),
  terms_text_version text not null check (char_length(terms_text_version) between 1 and 40)
);

create index if not exists gdpr_consent_records_user_id_idx
  on public.gdpr_consent_records(user_id, accepted_at desc);

alter table public.gdpr_consent_records enable row level security;

drop policy if exists gdpr_consent_records_read_own on public.gdpr_consent_records;
create policy gdpr_consent_records_read_own
  on public.gdpr_consent_records for select to authenticated
  using (user_id = auth.uid());

revoke all on public.gdpr_consent_records from anon, authenticated;
grant select on public.gdpr_consent_records to authenticated;

create or replace function public.record_gdpr_consent(
  p_privacy_version text,
  p_terms_text_version text,
  p_terms_accepted boolean,
  p_health_data_accepted boolean
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  new_id bigint;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if not p_terms_accepted or not p_health_data_accepted then
    raise exception 'Both informed consents are required'
      using errcode = '22023';
  end if;
  if char_length(btrim(p_privacy_version)) not between 1 and 40
    or char_length(btrim(p_terms_text_version)) not between 1 and 40 then
    raise exception 'Consent versions are required'
      using errcode = '22023';
  end if;

  insert into public.gdpr_consent_records (
    user_id,
    terms_accepted,
    health_data_accepted,
    privacy_version,
    terms_text_version
  )
  values (
    auth.uid(),
    p_terms_accepted,
    p_health_data_accepted,
    btrim(p_privacy_version),
    btrim(p_terms_text_version)
  )
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function public.record_gdpr_consent(text, text, boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.record_gdpr_consent(text, text, boolean, boolean)
  to authenticated;

create or replace function public.leave_family(p_family_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if exists (
    select 1
    from public.family_memberships membership
    where membership.family_id = p_family_id
      and membership.user_id = current_user_id
      and membership.role = 'owner'
  ) then
    raise exception 'The family owner must delete or transfer the family'
      using errcode = '42501';
  end if;

  delete from public.family_memberships
  where family_id = p_family_id
    and user_id = current_user_id;
end;
$$;

revoke all on function public.leave_family(uuid)
  from public, anon, authenticated;
grant execute on function public.leave_family(uuid) to authenticated;

create or replace function public.delete_gdpr_account()
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  delete from public.families
  where created_by = current_user_id;

  delete from public.family_memberships
  where user_id = current_user_id;

  delete from public.gdpr_consent_records
  where user_id = current_user_id;

  delete from public.family_invites
  where created_by = current_user_id
     or accepted_by = current_user_id;

  delete from auth.users
  where id = current_user_id;
end;
$$;

revoke all on function public.delete_gdpr_account()
  from public, anon, authenticated;
grant execute on function public.delete_gdpr_account() to authenticated;

-- Confirmación de mayoría de edad (18+) registrada como prueba de consentimiento.
-- Base: RGPD art. 7.1 (el responsable debe poder demostrar el consentimiento) y
-- LOPDGDD art. 7 (edad mínima de 14 años para consentir en España). Galenia exige 18.
-- Migración NO destructiva: los registros anteriores quedan con adult_confirmed = false,
-- que es lo cierto: esa confirmación no se pidió entonces.

alter table public.gdpr_consent_records
  add column if not exists adult_confirmed boolean not null default false;

-- Nueva firma con la confirmación de edad. Sin ella no se registra consentimiento.
create or replace function public.record_gdpr_consent(
  p_privacy_version text,
  p_terms_text_version text,
  p_terms_accepted boolean,
  p_health_data_accepted boolean,
  p_adult_confirmed boolean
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
  if not coalesce(p_adult_confirmed, false) then
    raise exception 'Adult confirmation (18+) is required'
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
    terms_text_version,
    adult_confirmed
  )
  values (
    auth.uid(),
    p_terms_accepted,
    p_health_data_accepted,
    btrim(p_privacy_version),
    btrim(p_terms_text_version),
    true
  )
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function public.record_gdpr_consent(text, text, boolean, boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.record_gdpr_consent(text, text, boolean, boolean, boolean)
  to authenticated;

-- Versiones antiguas de la app llaman con 4 parámetros: se les rechaza para que actualicen.
-- Así nunca queda un consentimiento sin confirmación de edad.
drop function if exists public.record_gdpr_consent(text, text, boolean, boolean);

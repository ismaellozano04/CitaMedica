-- Confirmación de edad mínima como prueba del consentimiento.
--
-- Por qué se guarda la edad mínima aplicada y no solo un "sí":
-- la edad mínima para consentir cambia según el país (RGPD art. 8: 13 a 16 años según el
-- Estado miembro; en España 14, LOPDGDD art. 7). Si la app sube o baja su mínimo, los registros
-- antiguos deben poder demostrar qué edad se exigía en su momento.
--
-- Base legal (orientativa, pendiente de revisión por abogado):
-- - RGPD art. 7.1: el responsable debe poder demostrar el consentimiento.
-- - RGPD art. 9: los datos de salud requieren consentimiento explícito.
--
-- Migración NO destructiva. Los registros anteriores quedan con age_minimum_confirmed = false
-- y minimum_age = null: esa confirmación no se pidió entonces.

alter table public.gdpr_consent_records
  add column if not exists age_minimum_confirmed boolean not null default false,
  add column if not exists minimum_age smallint;

-- Retira las firmas anteriores (no aplicadas en producción).
drop function if exists public.record_gdpr_consent(text, text, boolean, boolean);
drop function if exists public.record_gdpr_consent(text, text, boolean, boolean, boolean);

create or replace function public.record_gdpr_consent(
  p_privacy_version text,
  p_terms_text_version text,
  p_terms_accepted boolean,
  p_health_data_accepted boolean,
  p_age_minimum_confirmed boolean,
  p_minimum_age smallint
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
  if not coalesce(p_age_minimum_confirmed, false) or p_minimum_age is null or p_minimum_age < 13 then
    raise exception 'Minimum age confirmation is required'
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
    age_minimum_confirmed,
    minimum_age
  )
  values (
    auth.uid(),
    p_terms_accepted,
    p_health_data_accepted,
    btrim(p_privacy_version),
    btrim(p_terms_text_version),
    true,
    p_minimum_age
  )
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function public.record_gdpr_consent(text, text, boolean, boolean, boolean, smallint)
  from public, anon, authenticated;
grant execute on function public.record_gdpr_consent(text, text, boolean, boolean, boolean, smallint)
  to authenticated;

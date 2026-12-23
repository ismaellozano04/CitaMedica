-- Permite borrar cuentas de Supabase Auth sin bloquearse por autoría histórica.
-- Las filas conservan los datos cifrados o familiares; solo se pierde la referencia al autor.

alter table public.families alter column created_by drop not null;
alter table public.families drop constraint if exists families_created_by_fkey;
alter table public.families
  add constraint families_created_by_fkey
  foreign key (created_by) references auth.users(id) on delete set null;

alter table public.family_vaults alter column updated_by drop not null;
alter table public.family_vaults drop constraint if exists family_vaults_updated_by_fkey;
alter table public.family_vaults
  add constraint family_vaults_updated_by_fkey
  foreign key (updated_by) references auth.users(id) on delete set null;

alter table public.family_invites alter column created_by drop not null;
alter table public.family_invites drop constraint if exists family_invites_created_by_fkey;
alter table public.family_invites
  add constraint family_invites_created_by_fkey
  foreign key (created_by) references auth.users(id) on delete set null;

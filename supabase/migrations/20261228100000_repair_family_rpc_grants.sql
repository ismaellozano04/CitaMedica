-- Repara los permisos de las funciones de familia para usuarios con sesión iniciada.
-- Es idempotente y segura: solo toca las funciones que existen en la base de datos,
-- así que funciona aunque una versión anterior de la función ya no exista.

grant usage on schema public to authenticated;

do $$
declare
  fn record;
begin
  for fn in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'create_family_with_vault', 'save_family_vault', 'issue_family_invite',
        'accept_family_invite', 'is_family_member', 'is_family_admin',
        'delete_family', 'leave_family', 'list_family_members',
        'remove_family_member', 'cancel_family_invite', 'set_family_join_code',
        'join_family_with_code', 'record_gdpr_consent', 'delete_gdpr_account'
      )
  loop
    execute format('revoke all on function %s from public, anon', fn.sig);
    execute format('grant execute on function %s to authenticated', fn.sig);
  end loop;
end $$;

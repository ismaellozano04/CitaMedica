-- Repara los permisos de las funciones de familia para usuarios con sesión iniciada.
-- Es idempotente: se puede ejecutar aunque las migraciones anteriores ya estén aplicadas.

grant usage on schema public to authenticated;

revoke all on function public.create_family_with_vault(text, text) from public, anon;
grant execute on function public.create_family_with_vault(text, text) to authenticated;

revoke all on function public.save_family_vault(uuid, text, bigint) from public, anon;
grant execute on function public.save_family_vault(uuid, text, bigint) to authenticated;

revoke all on function public.issue_family_invite(uuid, text, text, timestamptz) from public, anon;
grant execute on function public.issue_family_invite(uuid, text, text, timestamptz) to authenticated;

revoke all on function public.accept_family_invite(text) from public, anon;
grant execute on function public.accept_family_invite(text) to authenticated;

revoke all on function public.is_family_member(uuid) from public, anon;
grant execute on function public.is_family_member(uuid) to authenticated;

revoke all on function public.is_family_admin(uuid) from public, anon;
grant execute on function public.is_family_admin(uuid) to authenticated;

revoke all on function public.delete_family(uuid) from public, anon;
grant execute on function public.delete_family(uuid) to authenticated;

revoke all on function public.leave_family(uuid) from public, anon;
grant execute on function public.leave_family(uuid) to authenticated;

revoke all on function public.list_family_members(uuid) from public, anon;
grant execute on function public.list_family_members(uuid) to authenticated;

revoke all on function public.remove_family_member(uuid, uuid) from public, anon;
grant execute on function public.remove_family_member(uuid, uuid) to authenticated;

revoke all on function public.cancel_family_invite(uuid) from public, anon;
grant execute on function public.cancel_family_invite(uuid) to authenticated;

revoke all on function public.set_family_join_code(uuid, text) from public, anon;
grant execute on function public.set_family_join_code(uuid, text) to authenticated;

revoke all on function public.join_family_with_code(text) from public, anon;
grant execute on function public.join_family_with_code(text) to authenticated;

revoke all on function public.record_gdpr_consent(text, text, boolean, boolean) from public, anon;
grant execute on function public.record_gdpr_consent(text, text, boolean, boolean) to authenticated;

revoke all on function public.delete_gdpr_account() from public, anon;
grant execute on function public.delete_gdpr_account() to authenticated;

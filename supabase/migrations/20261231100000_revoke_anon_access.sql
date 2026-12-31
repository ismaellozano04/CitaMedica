-- Defensa en profundidad: el rol anónimo no debe tener ningún permiso
-- sobre las tablas de Galenia. La seguridad por filas ya lo bloquea, pero
-- así no depende de que una política futura quede mal escrita.

revoke all on public.families from anon;
revoke all on public.family_memberships from anon;
revoke all on public.family_vaults from anon;
revoke all on public.family_invites from anon;
revoke all on public.gdpr_consent_records from anon;

-- Ninguna función de la app debe poder ejecutarse sin sesión.
revoke execute on all functions in schema public from anon;

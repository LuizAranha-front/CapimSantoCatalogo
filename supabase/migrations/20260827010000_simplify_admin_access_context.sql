create or replace function api.admin_get_access_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  admin_role text;
  admin_is_active boolean := false;
begin
  if caller_id is not null then
    select admin_user.role, admin_user.is_active
      into admin_role, admin_is_active
    from private.admin_users as admin_user
    where admin_user.user_id = caller_id;
  end if;

  return jsonb_build_object(
    'role', admin_role,
    'isAdmin', coalesce(admin_role = 'admin', false),
    'isActive', coalesce(admin_is_active, false)
  );
end;
$$;

revoke all on function api.admin_get_access_context() from public, anon, authenticated;
grant execute on function api.admin_get_access_context() to authenticated;

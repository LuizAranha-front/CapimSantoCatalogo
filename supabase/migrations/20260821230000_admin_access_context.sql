create or replace function api.admin_get_access_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  current_aal text;
  admin_row private.admin_users;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  current_aal := case
    when auth.jwt() ->> 'aal' = 'aal2' then 'aal2'
    else 'aal1'
  end;

  select au.*
  into admin_row
  from private.admin_users au
  where au.user_id = caller_id;

  if not found then
    return jsonb_build_object(
      'isAdmin', false,
      'isActive', false,
      'role', null,
      'currentAal', current_aal,
      'requiresMfa', false
    );
  end if;

  return jsonb_build_object(
    'isAdmin', true,
    'isActive', admin_row.is_active,
    'role', admin_row.role,
    'currentAal', current_aal,
    'requiresMfa', admin_row.is_active and current_aal = 'aal1'
  );
end;
$$;

revoke all on function api.admin_get_access_context() from public;
revoke all on function api.admin_get_access_context() from anon;
grant execute on function api.admin_get_access_context() to authenticated;

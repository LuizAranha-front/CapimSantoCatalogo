create or replace function private.require_active_admin()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  if not exists (
    select 1
    from private.admin_users as admin_user
    where admin_user.user_id = caller_id
      and admin_user.role = 'admin'
      and admin_user.is_active = true
  ) then
    raise exception using errcode = '42501', message = 'ACTIVE_ADMIN_REQUIRED';
  end if;

  return caller_id;
end;
$$;

revoke all on function private.require_active_admin() from public, anon, authenticated;

create or replace function private.require_admin_aal2()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  return private.require_active_admin();
end;
$$;

revoke all on function private.require_admin_aal2() from public, anon, authenticated;

create or replace function api.admin_get_access_context()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  admin_role text;
  admin_is_active boolean := false;
  claimed_aal text := auth.jwt() ->> 'aal';
  current_aal text := case
    when claimed_aal in ('aal1', 'aal2') then claimed_aal
    else 'aal1'
  end;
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
    'isActive', coalesce(admin_is_active, false),
    'currentAal', current_aal,
    'requiresMfa', false
  );
end;
$$;

revoke all on function api.admin_get_access_context() from public, anon;
grant execute on function api.admin_get_access_context() to authenticated;

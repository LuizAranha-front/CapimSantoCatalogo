revoke all on schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all sequences in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;

alter default privileges in schema private revoke all on tables from public, anon, authenticated;
alter default privileges in schema private revoke all on sequences from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;

alter table private.categories enable row level security;
alter table private.products enable row level security;
alter table private.inventory enable row level security;
alter table private.admin_users enable row level security;
alter table private.audit_log enable row level security;

alter table private.categories force row level security;
alter table private.products force row level security;
alter table private.inventory force row level security;
alter table private.admin_users force row level security;
alter table private.audit_log force row level security;

create or replace function private.require_admin_aal2()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_aal text := auth.jwt() ->> 'aal';
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if caller_aal is distinct from 'aal2' then
    raise exception using errcode = '42501', message = 'AAL2_REQUIRED';
  end if;
  if not exists (
    select 1 from private.admin_users au
    where au.user_id = caller_id and au.is_active and au.role = 'admin'
  ) then
    raise exception using errcode = '42501', message = 'ACTIVE_ADMIN_REQUIRED';
  end if;
  return caller_id;
end;
$$;

revoke all on function private.require_admin_aal2() from public, anon, authenticated;
grant usage on schema api to anon, authenticated;

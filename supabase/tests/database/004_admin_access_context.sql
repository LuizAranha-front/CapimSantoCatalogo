begin;
select plan(25);

insert into auth.users(id,email) values
  ('40000000-0000-0000-0000-000000000001','active-admin-context@test.local'),
  ('40000000-0000-0000-0000-000000000002','inactive-admin-context@test.local'),
  ('40000000-0000-0000-0000-000000000003','regular-context@test.local'),
  ('40000000-0000-0000-0000-000000000004','other-admin-context@test.local');

insert into private.admin_users(user_id,role,is_active) values
  ('40000000-0000-0000-0000-000000000001','admin',true),
  ('40000000-0000-0000-0000-000000000002','admin',false),
  ('40000000-0000-0000-0000-000000000004','admin',true);

select ok(not exists (
  select 1 from information_schema.routine_privileges
  where routine_schema='api' and routine_name='admin_get_access_context'
    and grantee='PUBLIC' and privilege_type='EXECUTE'
), 'O PUBLIC has no EXECUTE');
select ok(not has_function_privilege('anon','api.admin_get_access_context()','EXECUTE'), 'A/O anon has no EXECUTE');
select ok(has_function_privilege('authenticated','api.admin_get_access_context()','EXECUTE'), 'B/N authenticated has EXECUTE');
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='api' and p.proname='admin_get_access_context' and p.pronargs=0),
  1::bigint,
  'I RPC has exactly one zero-argument overload'
);
select is(
  (select p.provolatile::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='api' and p.proname='admin_get_access_context' and p.pronargs=0),
  's'::text,
  'I RPC is STABLE'
);
select ok(
  (select p.prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='api' and p.proname='admin_get_access_context' and p.pronargs=0),
  'I RPC uses SECURITY DEFINER'
);
select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='api' and p.proname='admin_get_access_context' and p.pronargs=0),
  'I RPC fixes an empty search_path'
);
select is(
  (select pg_get_userbyid(p.proowner) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='api' and p.proname='admin_get_access_context' and p.pronargs=0),
  'postgres'::name,
  'I RPC remains owned by postgres'
);

set local role anon;
select set_config('request.jwt.claims','{"role":"anon","aal":"aal1"}',true);
select throws_ok($$select api.admin_get_access_context()$$, '42501', null, 'A anon execution is denied');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal1"}',true);
select is(api.admin_get_access_context(), '{"role": null, "isAdmin": false, "isActive": false}'::jsonb, 'C regular authenticated user is not admin');
select ok(not api.admin_get_access_context() ? 'currentAal', 'E currentAal is absent from the contract');
select ok(not api.admin_get_access_context() ? 'requiresMfa', 'F requiresMfa is absent from the contract');

select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000003","role":"admin","aal":"aal2","user_metadata":{"role":"admin"},"app_metadata":{"role":"admin"}}',true);
select is(api.admin_get_access_context()->>'role', null, 'H forged JWT role is ignored');
select is((api.admin_get_access_context()->>'isAdmin')::boolean, false, 'G/H forged JWT claims and metadata cannot create admin authority');

select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}',true);
select is(api.admin_get_access_context(), '{"role": "admin", "isAdmin": true, "isActive": true}'::jsonb, 'D active admin AAL1 receives active context');
select lives_ok($$select api.admin_create_category('AAL1 allowed')$$, 'L existing admin RPC allows active admin AAL1');

select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select is(api.admin_get_access_context(), '{"role": "admin", "isAdmin": true, "isActive": true}'::jsonb, 'D active admin response does not depend on AAL');
select lives_ok($$select api.admin_create_category('Context Test Category')$$, 'M active admin AAL2 still uses existing admin RPC');

select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}',true);
select is(api.admin_get_access_context(), '{"role": "admin", "isAdmin": true, "isActive": false}'::jsonb, 'C inactive admin receives inactive context');
select throws_ok($$select api.admin_create_category('Inactive AAL1 forbidden')$$, '42501', 'ACTIVE_ADMIN_REQUIRED', 'M inactive admin AAL1 cannot write');

select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}',true);
select is(api.admin_get_access_context(), '{"role": "admin", "isAdmin": true, "isActive": false}'::jsonb, 'C inactive admin response does not depend on AAL');
select throws_ok($$select api.admin_create_category('Inactive AAL2 forbidden')$$, '42501', 'ACTIVE_ADMIN_REQUIRED', 'M inactive admin AAL2 cannot write');

select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2","user_id":"40000000-0000-0000-0000-000000000004"}',true);
select is((api.admin_get_access_context()->>'isAdmin')::boolean, false, 'J user A cannot query user B context through forged claim');
select throws_ok($$select * from private.admin_users$$, '42501', null, 'K direct private.admin_users SELECT remains denied');

reset role;
select is(
  (select array_agg(grantee::text order by grantee) from information_schema.routine_privileges
   where routine_schema='api' and routine_name='admin_get_access_context'
     and privilege_type='EXECUTE' and grantee <> 'postgres'),
  array['authenticated']::text[],
  'N external grants are exactly authenticated EXECUTE'
);

select * from finish();
rollback;

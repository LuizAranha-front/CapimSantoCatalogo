begin;

select plan(30);

select has_function('private', 'require_active_admin', array[]::text[], 'helper de admin ativo existe');
select ok(
  (select procedure.prosecdef
   from pg_proc as procedure
   join pg_namespace as namespace on namespace.oid = procedure.pronamespace
   where namespace.nspname = 'private' and procedure.proname = 'require_active_admin' and procedure.pronargs = 0),
  'helper de admin ativo usa security definer'
);
select ok(
  (select procedure.proconfig @> array['search_path=""']
   from pg_proc as procedure
   join pg_namespace as namespace on namespace.oid = procedure.pronamespace
   where namespace.nspname = 'private' and procedure.proname = 'require_active_admin' and procedure.pronargs = 0),
  'helper de admin ativo fixa search_path vazio'
);
select volatility_is(
  'private',
  'require_active_admin',
  array[]::text[],
  'stable',
  'helper de admin ativo e STABLE'
);
select ok(not has_function_privilege('public', 'private.require_active_admin()', 'execute'), 'public nao executa helper privado');
select ok(not has_function_privilege('anon', 'private.require_active_admin()', 'execute'), 'anon nao executa helper privado');
select ok(not has_function_privilege('authenticated', 'private.require_active_admin()', 'execute'), 'authenticated nao executa helper privado');
select hasnt_function('private', 'require_admin_aal2', array[]::text[], 'helper legado nao existe mais');

select ok(
  position('private.require_active_admin()' in pg_get_functiondef('api.admin_create_category(text)'::regprocedure)) > 0,
  'admin_create_category usa helper de admin ativo'
);
select ok(
  position('private.require_active_admin()' in pg_get_functiondef('api.admin_create_product(jsonb)'::regprocedure)) > 0,
  'admin_create_product usa helper de admin ativo'
);
select ok(
  position('private.require_active_admin()' in pg_get_functiondef('api.admin_update_product(integer,bigint,jsonb)'::regprocedure)) > 0,
  'admin_update_product usa helper de admin ativo'
);
select ok(
  position('private.require_active_admin()' in pg_get_functiondef('api.admin_change_product_lifecycle(integer,bigint,text)'::regprocedure)) > 0,
  'admin_change_product_lifecycle usa helper de admin ativo'
);
select ok(
  position('private.require_active_admin()' in pg_get_functiondef('api.admin_update_inventory(integer,bigint,text,integer)'::regprocedure)) > 0,
  'admin_update_inventory usa helper de admin ativo'
);
select ok(
  position('require_admin_aal2' in pg_get_functiondef('api.admin_create_category(text)'::regprocedure)) = 0,
  'admin_create_category nao referencia helper legado'
);
select ok(
  position('require_admin_aal2' in pg_get_functiondef('api.admin_create_product(jsonb)'::regprocedure)) = 0,
  'admin_create_product nao referencia helper legado'
);
select ok(
  position('require_admin_aal2' in pg_get_functiondef('api.admin_update_product(integer,bigint,jsonb)'::regprocedure)) = 0,
  'admin_update_product nao referencia helper legado'
);
select ok(
  position('require_admin_aal2' in pg_get_functiondef('api.admin_change_product_lifecycle(integer,bigint,text)'::regprocedure)) = 0,
  'admin_change_product_lifecycle nao referencia helper legado'
);
select ok(
  position('require_admin_aal2' in pg_get_functiondef('api.admin_update_inventory(integer,bigint,text,integer)'::regprocedure)) = 0,
  'admin_update_inventory nao referencia helper legado'
);

insert into auth.users (id, email)
values
  ('60000000-0000-0000-0000-000000000001', 'active-aal@test.local'),
  ('60000000-0000-0000-0000-000000000002', 'inactive@test.local'),
  ('60000000-0000-0000-0000-000000000003', 'no-admin@test.local'),
  ('60000000-0000-0000-0000-000000000004', 'invalid-role@test.local');

insert into private.admin_users (user_id, role, is_active)
values
  ('60000000-0000-0000-0000-000000000001', 'admin', true),
  ('60000000-0000-0000-0000-000000000002', 'admin', false);

select throws_ok(
  $$insert into private.admin_users (user_id, role, is_active)
    values ('60000000-0000-0000-0000-000000000004', 'editor', true)$$,
  '23514',
  null,
  'schema rejeita role diferente de admin'
);

set local role anon;
select throws_ok($$select api.admin_create_category('Anon')$$, '42501', null, 'anon nao executa RPC administrativo');
select lives_ok($$select api.list_public_categories()$$, 'RPC publico permanece acessivel para anon');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{}', true);
select throws_ok($$select api.admin_create_category('Sem uid')$$, '42501', 'AUTH_REQUIRED', 'auth.uid ausente e rejeitado');

select set_config('request.jwt.claims', '{"sub":"60000000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select api.admin_create_category('Sem cadastro')$$, '42501', 'ACTIVE_ADMIN_REQUIRED', 'authenticated sem cadastro de admin e rejeitado');

select set_config('request.jwt.claims', '{"sub":"60000000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select api.admin_create_category('Inativo')$$, '42501', 'ACTIVE_ADMIN_REQUIRED', 'admin inativo e rejeitado');

select set_config('request.jwt.claims', '{"sub":"60000000-0000-0000-0000-000000000004","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select api.admin_create_category('Role invalida')$$, '42501', 'ACTIVE_ADMIN_REQUIRED', 'usuario sem role admin valida e rejeitado');

select set_config('request.jwt.claims', '{"sub":"60000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select lives_ok($$select api.admin_create_category('Admin AAL1')$$, 'admin ativo AAL1 e permitido');

select set_config('request.jwt.claims', '{"sub":"60000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$select api.admin_create_category('Admin AAL2')$$, 'admin ativo AAL2 e permitido');

select set_config('request.jwt.claims', '{"sub":"60000000-0000-0000-0000-000000000003","role":"admin","aal":"aal2","user_metadata":{"role":"admin"},"app_metadata":{"role":"admin"}}', true);
select throws_ok($$select api.admin_create_category('JWT forjado')$$, '42501', 'ACTIVE_ADMIN_REQUIRED', 'role forjada no JWT nao concede acesso');
select throws_ok($$select * from private.admin_users$$, '42501', null, 'authenticated continua sem acesso direto a private.admin_users');
reset role;

select set_config('request.jwt.claims', '{"sub":"60000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select is(private.require_active_admin(), '60000000-0000-0000-0000-000000000001'::uuid, 'helper retorna o auth.uid real');

select * from finish();
rollback;

begin;

select no_plan();

select has_function('api', 'admin_list_categories', array[]::text[], 'admin_list_categories existe sem argumentos');
select has_function('api', 'admin_list_products', array[]::text[], 'admin_list_products existe sem argumentos');
select is((select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='api' and p.proname='admin_list_categories'), 1::bigint, 'admin_list_categories nao possui overload');
select is((select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='api' and p.proname='admin_list_products'), 1::bigint, 'admin_list_products nao possui overload');

select volatility_is('api', 'admin_list_categories', array[]::text[], 'stable', 'categories e STABLE');
select volatility_is('api', 'admin_list_products', array[]::text[], 'stable', 'products e STABLE');
select ok((select p.prosecdef from pg_proc p where p.oid='api.admin_list_categories()'::regprocedure), 'categories usa SECURITY DEFINER');
select ok((select p.prosecdef from pg_proc p where p.oid='api.admin_list_products()'::regprocedure), 'products usa SECURITY DEFINER');
select ok((select p.proconfig @> array['search_path=""'] from pg_proc p where p.oid='api.admin_list_categories()'::regprocedure), 'categories fixa search_path vazio');
select ok((select p.proconfig @> array['search_path=""'] from pg_proc p where p.oid='api.admin_list_products()'::regprocedure), 'products fixa search_path vazio');
select is((select pg_get_userbyid(p.proowner) from pg_proc p where p.oid='api.admin_list_categories()'::regprocedure), 'postgres', 'categories tem owner esperado');
select is((select pg_get_userbyid(p.proowner) from pg_proc p where p.oid='api.admin_list_products()'::regprocedure), 'postgres', 'products tem owner esperado');
select ok(position('private.require_active_admin()' in pg_get_functiondef('api.admin_list_categories()'::regprocedure)) > 0, 'categories exige admin ativo');
select ok(position('private.require_active_admin()' in pg_get_functiondef('api.admin_list_products()'::regprocedure)) > 0, 'products exige admin ativo');

select ok(not has_function_privilege('public', 'api.admin_list_categories()', 'execute'), 'PUBLIC nao executa categories');
select ok(not has_function_privilege('anon', 'api.admin_list_categories()', 'execute'), 'anon nao executa categories');
select ok(has_function_privilege('authenticated', 'api.admin_list_categories()', 'execute'), 'authenticated executa categories');
select ok(not has_function_privilege('public', 'api.admin_list_products()', 'execute'), 'PUBLIC nao executa products');
select ok(not has_function_privilege('anon', 'api.admin_list_products()', 'execute'), 'anon nao executa products');
select ok(has_function_privilege('authenticated', 'api.admin_list_products()', 'execute'), 'authenticated executa products');

insert into auth.users (id, email)
values
  ('70000000-0000-0000-0000-000000000001', 'active-admin-read@test.local'),
  ('70000000-0000-0000-0000-000000000002', 'inactive-admin-read@test.local'),
  ('70000000-0000-0000-0000-000000000003', 'non-admin-read@test.local');

insert into private.admin_users (user_id, role, is_active)
values
  ('70000000-0000-0000-0000-000000000001', 'admin', true),
  ('70000000-0000-0000-0000-000000000002', 'admin', false);

insert into private.categories (id, name, normalized_name, sort_order, version)
values
  ('category-z', 'Category Z', 'category-z', 20, 3),
  ('category-b', 'Category B', 'category-b', 10, 2),
  ('category-a', 'Category A', 'category-a', 10, 4),
  ('empty-category', 'Empty Category', 'empty-category', 30, 5);

insert into private.products (
  id, sku, slug, name, category_id, status, is_available, is_featured,
  sale_type, price_mode, price_cents, currency, image_primary,
  short_description, description, usage_suggestion, properties, cautions,
  ingredients, gluten_statement, sort_order, version
)
values
  (7001, 'READ-001', 'read-draft', 'Read Draft', 'category-a', 'draft', true, false,
   'bulk', 'per_kg', 12345, 'BRL', '/draft.webp', 'Draft short', 'Draft description',
   'Draft usage', array['Property A'], array['Caution A'], array['Ingredient A'],
   'Contains no gluten claim.', 10, 7),
  (7002, 'READ-002', 'read-active', 'Read Active', 'category-b', 'active', true, true,
   'unit', 'per_unit', 250, 'BRL', null, null, null, null, '{}'::text[], null, null,
   null, 20, 8),
  (7003, 'READ-003', 'read-inactive', 'Read Inactive', 'category-z', 'inactive', false, false,
   'bulk', 'per_kg', 999, 'BRL', null, null, null, null, '{}'::text[], null, null,
   null, 30, 9),
  (7004, 'READ-004', 'read-archived', 'Read Archived', 'category-z', 'archived', false, false,
   'unit', 'per_unit', 100, 'BRL', null, null, null, null, '{}'::text[], null, null,
   null, null, 10);

insert into private.inventory (product_id, tracking_mode, available_quantity, version)
values
  (7001, 'untracked', null, 11),
  (7002, 'tracked', 0, 12),
  (7003, 'tracked', 125, 13),
  (7004, 'untracked', null, 14);

set local role anon;
select throws_ok($$select api.admin_list_categories()$$, '42501', null, 'anon nao executa categories');
select throws_ok($$select api.admin_list_products()$$, '42501', null, 'anon nao executa products');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
select throws_ok($$select api.admin_list_categories()$$, '42501', 'ACTIVE_ADMIN_REQUIRED', 'nao-admin nao le categories');
select throws_ok($$select api.admin_list_products()$$, '42501', 'ACTIVE_ADMIN_REQUIRED', 'nao-admin nao le products');

select set_config('request.jwt.claims', '{"sub":"70000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$select api.admin_list_categories()$$, '42501', 'ACTIVE_ADMIN_REQUIRED', 'admin inativo nao le categories');
select throws_ok($$select api.admin_list_products()$$, '42501', 'ACTIVE_ADMIN_REQUIRED', 'admin inativo nao le products');

select set_config('request.jwt.claims', '{"sub":"70000000-0000-0000-0000-000000000003","role":"admin","user_metadata":{"role":"admin"},"app_metadata":{"role":"admin"}}', true);
select throws_ok($$select api.admin_list_categories()$$, '42501', 'ACTIVE_ADMIN_REQUIRED', 'claims forjadas nao liberam categories');
select throws_ok($$select api.admin_list_products()$$, '42501', 'ACTIVE_ADMIN_REQUIRED', 'claims forjadas nao liberam products');

select set_config('request.jwt.claims', '{"sub":"70000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok($$select api.admin_list_categories()$$, 'admin ativo le categories');
select lives_ok($$select api.admin_list_products()$$, 'admin ativo le products');
select set_config('test.admin_categories', api.admin_list_categories()::text, true);
select set_config('test.admin_products', api.admin_list_products()::text, true);
reset role;

select is(jsonb_array_length(current_setting('test.admin_categories')::jsonb), 4, 'categoria vazia aparece');
select is((select jsonb_agg(item->>'id') from jsonb_array_elements(current_setting('test.admin_categories')::jsonb) item), '["category-a", "category-b", "category-z", "empty-category"]'::jsonb, 'categorias usam ordering deterministico');
select is((current_setting('test.admin_categories')::jsonb->0->>'sortOrder')::integer, 10, 'sortOrder de categoria preservado');
select is((current_setting('test.admin_categories')::jsonb->0->>'version')::bigint, 4::bigint, 'version de categoria preservada');
select ok(current_setting('test.admin_categories')::jsonb->0 ? 'createdAt', 'createdAt de categoria presente');
select ok(current_setting('test.admin_categories')::jsonb->0 ? 'updatedAt', 'updatedAt de categoria presente');
select ok(not (current_setting('test.admin_categories')::jsonb->0 ? 'normalizedName'), 'normalizedName ausente');

select is(jsonb_array_length(current_setting('test.admin_products')::jsonb), 4, 'todos os produtos aparecem');
select is((select jsonb_agg(item->'product'->>'status' order by item->'product'->>'status') from jsonb_array_elements(current_setting('test.admin_products')::jsonb) item), '["active", "archived", "draft", "inactive"]'::jsonb, 'todos os status administrativos aparecem');
select is((current_setting('test.admin_products')::jsonb->0->'product'->>'sku'), 'READ-001', 'SKU presente');
select is((current_setting('test.admin_products')::jsonb->0->'product'->>'categoryId'), 'category-a', 'categoryId preservado');
select is((current_setting('test.admin_products')::jsonb->0->'product'->>'saleType'), 'bulk', 'saleType preservado');
select is((current_setting('test.admin_products')::jsonb->0->'product'->'pricePolicy'->>'mode'), 'per_kg', 'price mode preservado');
select is((current_setting('test.admin_products')::jsonb->0->'product'->'pricePolicy'->>'priceCents')::integer, 12345, 'centavos inteiros preservados');
select is((current_setting('test.admin_products')::jsonb->0->'product'->'pricePolicy'->>'currency'), 'BRL', 'BRL preservado');
select is((current_setting('test.admin_products')::jsonb->0->'product'->>'shortDescription'), 'Draft short', 'shortDescription preservada');
select is((current_setting('test.admin_products')::jsonb->0->'product'->>'description'), 'Draft description', 'description preservada');
select is((current_setting('test.admin_products')::jsonb->0->'product'->'properties'->>0), 'Property A', 'properties preservadas');
select is((current_setting('test.admin_products')::jsonb->0->'product'->'ingredients'->>0), 'Ingredient A', 'ingredients preservados');
select is((current_setting('test.admin_products')::jsonb->0->'product'->>'version')::bigint, 7::bigint, 'product.version preservada');
select ok(current_setting('test.admin_products')::jsonb->0->'product' ? 'createdAt', 'product.createdAt presente');
select ok(current_setting('test.admin_products')::jsonb->0->'product' ? 'updatedAt', 'product.updatedAt presente');
select is(current_setting('test.admin_products')::jsonb->0->'product'->'bulkConfig', 'null'::jsonb, 'bulkConfig explicitamente null');
select is(current_setting('test.admin_products')::jsonb->0->'product'->'unitConfig', 'null'::jsonb, 'unitConfig explicitamente null');

select is(current_setting('test.admin_products')::jsonb->0->'inventory'->'availableQuantity', 'null'::jsonb, 'untracked projeta quantidade null');
select is((current_setting('test.admin_products')::jsonb->1->'inventory'->>'availableQuantity')::integer, 0, 'tracked zero preservado');
select is((current_setting('test.admin_products')::jsonb->2->'inventory'->>'availableQuantity')::integer, 125, 'tracked positivo preservado');
select is((current_setting('test.admin_products')::jsonb->0->'inventory'->>'stockUnit'), 'gram', 'bulk deriva gram');
select is((current_setting('test.admin_products')::jsonb->1->'inventory'->>'stockUnit'), 'unit', 'unit deriva unit');
select is((current_setting('test.admin_products')::jsonb->1->'inventory'->>'version')::bigint, 12::bigint, 'inventory.version preservada');
select ok(current_setting('test.admin_products')::jsonb->1->'inventory' ? 'updatedAt', 'inventory.updatedAt presente');

set local role anon;
select is((select count(*) from api.list_public_products()), 1::bigint, 'publico continua vendo apenas active');
select ok(not ((select api.list_public_products()) ? 'sku'), 'SKU nao vaza no publico');
select ok(not ((select api.list_public_products()) ? 'status'), 'status nao vaza no publico');
select ok(not ((select api.list_public_products()) ? 'version'), 'version nao vaza no publico');
select ok(not ((select api.list_public_products()) ? 'createdAt'), 'timestamps nao vazam no publico');
select ok(not ((select api.list_public_products()) ? 'availableQuantity'), 'quantidade exata nao vaza no publico');
reset role;

select ok(not has_table_privilege('anon', 'private.categories', 'select'), 'anon continua sem grant em categories');
select ok(not has_table_privilege('authenticated', 'private.categories', 'select'), 'authenticated continua sem grant em categories');
select ok(not has_table_privilege('anon', 'private.products', 'select'), 'anon continua sem grant em products');
select ok(not has_table_privilege('authenticated', 'private.products', 'select'), 'authenticated continua sem grant em products');
select ok(not has_table_privilege('anon', 'private.inventory', 'select'), 'anon continua sem grant em inventory');
select ok(not has_table_privilege('authenticated', 'private.inventory', 'select'), 'authenticated continua sem grant em inventory');

delete from private.inventory where product_id = 7004;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$select api.admin_list_products()$$, 'P0001', 'INVENTORY_INTEGRITY_ERROR', 'inventory ausente falha fechado');
reset role;

select * from finish();
rollback;

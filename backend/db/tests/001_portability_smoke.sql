-- LOCAL-1 focal suite, derived from the existing Supabase SQL tests.
\set ON_ERROR_STOP on
begin;
create function pg_temp.assert_true(condition boolean, label text)
returns void language plpgsql as $$
begin
  if condition is not true then raise exception 'LOCAL-1 assertion failed: %', label; end if;
  raise notice 'PASS: %', label;
end $$;

select pg_temp.assert_true(current_setting('server_version_num')::integer >= 170000, '01 PostgreSQL 17');
select pg_temp.assert_true(to_regprocedure('extensions.unaccent(text)') is not null, '02 unaccent installed');
select pg_temp.assert_true(to_regprocedure('extensions.digest(bytea,text)') is not null, '03 pgcrypto installed');
select pg_temp.assert_true(to_regclass('auth.users') is null, '04 auth.users absent');
select pg_temp.assert_true(not exists(select 1 from pg_roles where rolname in ('anon','authenticated')), '05 PostgREST roles absent');
select pg_temp.assert_true(exists(select 1 from pg_roles where rolname='catalog_owner' and not rolsuper and not rolcanlogin), '06 owner restricted');
select pg_temp.assert_true(
  exists(select 1 from pg_roles where rolname='catalog_runtime_api' and not rolsuper and not rolcanlogin)
  and exists(select 1 from pg_roles where rolname='catalog_api_local' and not rolsuper and not rolcreatedb and not rolcreaterole and rolcanlogin and rolinherit)
  and pg_has_role('catalog_api_local', 'catalog_runtime_api', 'member'),
  '07 runtime group and API login restricted'
);
select pg_temp.assert_true(not has_table_privilege('catalog_runtime_api','private.orders','select'), '08 no direct order select');
select pg_temp.assert_true(not has_table_privilege('catalog_runtime_api','private.orders','insert'), '09 no direct order insert');
select pg_temp.assert_true(not has_table_privilege('catalog_runtime_api','private.orders','update'), '10 no direct order update');
select pg_temp.assert_true(not has_table_privilege('catalog_runtime_api','private.orders','delete'), '11 no direct order delete');
select pg_temp.assert_true(not has_table_privilege('catalog_runtime_api','private.inventory','select,insert,update,delete'), '12 no inventory CRUD');
select pg_temp.assert_true(not has_table_privilege('catalog_runtime_api','private.products','select,insert,update,delete'), '13 no product CRUD');
select pg_temp.assert_true(has_function_privilege('catalog_runtime_api','api.list_public_products()','execute'), '14 catalog execute granted');
select pg_temp.assert_true(not has_function_privilege('catalog_runtime_api','api.create_order(jsonb)','execute') and has_function_privilege('catalog_runtime_api','api.local5_create_order(jsonb,bytea,integer,integer,integer)','execute'), '15 protected create only');
select pg_temp.assert_true(not has_function_privilege('catalog_runtime_api','private.local1_change_order_lifecycle(bigint,bigint,text)','execute'), '16 admin lifecycle denied');

set local role catalog_owner;
select private.local1_create_category('LOCAL-1 Test');
select private.local1_create_product('{"slug":"local-1-unit","name":"LOCAL-1 Unit","categoryId":"local-1-test","isAvailable":true,"isFeatured":false,"saleType":"unit","priceCents":500,"properties":[]}'::jsonb);
select private.local1_change_product_lifecycle((select id from private.products where slug='local-1-unit'),1,'publish');
select private.local1_update_inventory((select id from private.products where slug='local-1-unit'),1,'tracked',10);
reset role;
select pg_temp.assert_true((select status='active' and version=2 from private.products where slug='local-1-unit'), '17 product lifecycle');
select pg_temp.assert_true((select available_quantity=10 and version=2 from private.inventory where product_id=(select id from private.products where slug='local-1-unit')), '18 inventory update');
select pg_temp.assert_true((select count(*)=1 from api.list_public_products()), '19 public catalog');
select pg_temp.assert_true(private.normalize_brazilian_phone('(85) 98765-4321')='85987654321', '20 phone canonicalization');

select id as product_id from private.products where slug='local-1-unit' \gset
set local role catalog_runtime_api;
select api.local5_create_order(jsonb_build_object(
  'idempotencyKey','91000000-0000-0000-0000-000000000001',
  'customer',jsonb_build_object('name','LOCAL-1 Test','phone','(85) 98765-4321'),
  'fulfillment',jsonb_build_object('type','pickup'),
  'items',jsonb_build_array(jsonb_build_object('productId',:product_id,'saleType','unit','quantity',2))
), decode(repeat('11',32),'hex'), 50, 5, 900);
select api.local5_create_order(jsonb_build_object(
  'idempotencyKey','91000000-0000-0000-0000-000000000001',
  'customer',jsonb_build_object('name','LOCAL-1 Test','phone','85987654321'),
  'fulfillment',jsonb_build_object('type','pickup'),
  'items',jsonb_build_array(jsonb_build_object('productId',:product_id,'saleType','unit','quantity',2))
), decode(repeat('11',32),'hex'), 50, 5, 900);
reset role;
select pg_temp.assert_true((select count(*)=1 from private.orders where idempotency_key='91000000-0000-0000-0000-000000000001'), '21 idempotent replay');
select pg_temp.assert_true((select customer_phone='85987654321' and total_cents=1000 from private.orders where idempotency_key='91000000-0000-0000-0000-000000000001'), '22 pricing and phone authority');

set local role catalog_owner;
select private.local1_change_order_lifecycle((select id from private.orders where idempotency_key='91000000-0000-0000-0000-000000000001'),1,'confirm');
reset role;
select pg_temp.assert_true((select available_quantity=8 and version=3 from private.inventory where product_id=(select id from private.products where slug='local-1-unit')), '23 confirm decrements inventory');
select pg_temp.assert_true((select status='confirmed' and version=2 from private.orders where idempotency_key='91000000-0000-0000-0000-000000000001'), '24 confirmation versioned');
set local role catalog_owner;
select private.local1_change_order_lifecycle((select id from private.orders where idempotency_key='91000000-0000-0000-0000-000000000001'),2,'cancel');
reset role;
select pg_temp.assert_true((select available_quantity=10 and version=4 from private.inventory where product_id=(select id from private.products where slug='local-1-unit')), '25 cancel restores inventory');
select pg_temp.assert_true((select status='cancelled' and version=3 from private.orders where idempotency_key='91000000-0000-0000-0000-000000000001'), '26 cancellation versioned');
select pg_temp.assert_true((select count(*)=1 from private.audit_log where action='order.create'), '27 replay audit single');
select pg_temp.assert_true((select count(*)>=6 from private.audit_log), '28 domain audit');
rollback;

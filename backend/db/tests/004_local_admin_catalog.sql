\set ON_ERROR_STOP on
begin;
create function pg_temp.assert_true(condition boolean,label text) returns void language plpgsql as $$ begin if condition is not true then raise exception 'LOCAL-4 assertion failed: %',label; end if; raise notice 'PASS: %',label; end $$;
set local role catalog_owner;
insert into private.local_admin_identities(id,email,password_hash) values('94000000-0000-0000-0000-000000000001','local4@example.test','$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA');
reset role;
select pg_temp.assert_true(not has_table_privilege('catalog_api_local','private.products','select,insert,update,delete'),'01 product CRUD denied');
select pg_temp.assert_true(not has_table_privilege('catalog_api_local','private.inventory','select,insert,update,delete'),'02 inventory CRUD denied');
select pg_temp.assert_true(not has_table_privilege('catalog_api_local','private.audit_log','select,insert,update,delete'),'03 audit CRUD denied');
select pg_temp.assert_true(has_function_privilege('catalog_api_local','api.local4_admin_catalog(uuid)','execute'),'04 catalog entry point granted');
set local role catalog_api_local;
select pg_temp.assert_true(jsonb_typeof(api.local4_admin_catalog('94000000-0000-0000-0000-000000000001')->'products')='array','05 read model');
select api.local4_admin_create_category('94000000-0000-0000-0000-000000000001','LOCAL-4 Test') as category \gset
select pg_temp.assert_true(:'category'::jsonb->>'id'='local-4-test','06 category create');
select api.local4_admin_create_product('94000000-0000-0000-0000-000000000001','{"slug":"local-4-product","name":"LOCAL-4 Product","categoryId":"local-4-test","isAvailable":true,"isFeatured":false,"saleType":"unit","priceCents":900,"properties":[]}'::jsonb) as created \gset
select pg_temp.assert_true((:'created'::jsonb#>>'{product,version}')::int=1,'07 product create');
select api.local4_admin_update_product('94000000-0000-0000-0000-000000000001',(:'created'::jsonb#>>'{product,id}')::int,1,'{"name":"LOCAL-4 Updated"}'::jsonb) as updated \gset
select pg_temp.assert_true((:'updated'::jsonb#>>'{product,version}')::int=2,'08 product optimistic update');
select :'created'::jsonb#>>'{product,id}' as product_id \gset
select set_config('test.product_id', :'product_id', true);
do $$ begin perform api.local4_admin_update_product('94000000-0000-0000-0000-000000000001',current_setting('test.product_id')::int,1,'{"name":"stale"}'::jsonb); raise exception 'expected stale'; exception when serialization_failure then raise notice 'PASS: 09 stale product denied'; end $$;
select api.local4_admin_change_product_lifecycle('94000000-0000-0000-0000-000000000001',(:'created'::jsonb#>>'{product,id}')::int,2,'publish') as lifecycle \gset
select pg_temp.assert_true(:'lifecycle'::jsonb#>>'{product,status}'='active','10 lifecycle publish');
do $$ begin perform api.local4_admin_change_product_lifecycle('94000000-0000-0000-0000-000000000001',current_setting('test.product_id')::int,3,'publish'); raise exception 'expected terminal transition rejection'; exception when invalid_parameter_value then raise notice 'PASS: 11 invalid lifecycle denied'; end $$;
select api.local4_admin_update_inventory('94000000-0000-0000-0000-000000000001',(:'created'::jsonb#>>'{product,id}')::int,1,'tracked',7) as inventory \gset
select pg_temp.assert_true((:'inventory'::jsonb->>'availableQuantity')::int=7 and (:'inventory'::jsonb->>'version')::int=2,'12 tracked inventory');
select api.local4_admin_update_inventory('94000000-0000-0000-0000-000000000001',(:'created'::jsonb#>>'{product,id}')::int,2,'untracked',null) as untracked \gset
select pg_temp.assert_true(:'untracked'::jsonb->>'availableQuantity' is null and :'untracked'::jsonb->>'trackingMode'='untracked','13 untracked inventory');
reset role;
select pg_temp.assert_true((select count(*)=6 and bool_and(actor_user_id='94000000-0000-0000-0000-000000000001') from private.audit_log where entity_id in ('local-4-test',(select id::text from private.products where slug='local-4-product'))),'14 audit actor and actions');
set local role catalog_owner; update private.local_admin_identities set is_active=false where id='94000000-0000-0000-0000-000000000001'; reset role;
set local role catalog_api_local;
do $$ begin perform api.local4_admin_catalog('94000000-0000-0000-0000-000000000001'); raise exception 'expected inactive denial'; exception when insufficient_privilege then raise notice 'PASS: 15 inactive actor denied'; end $$;
reset role;
rollback;

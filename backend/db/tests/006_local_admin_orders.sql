\set ON_ERROR_STOP on
begin;
create function pg_temp.assert_true(condition boolean,label text) returns void language plpgsql as $$ begin if condition is not true then raise exception 'LOCAL-6 assertion failed: %',label; end if; raise notice 'PASS: %',label; end $$;
set local role catalog_owner;
insert into private.local_admin_identities(id,email,password_hash) values('96000000-0000-0000-0000-000000000001','local6@example.test','$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA');
select private.local1_create_category('LOCAL-6') as category \gset
select private.local1_create_product('{"slug":"local-6-product","name":"LOCAL-6 Product","categoryId":"local-6","isAvailable":true,"isFeatured":false,"saleType":"unit","priceCents":900,"properties":[]}'::jsonb) as product \gset
select private.local1_change_product_lifecycle((:'product'::jsonb#>>'{product,id}')::int,1,'publish');
select api.create_order(pg_catalog.jsonb_build_object('idempotencyKey','96000000-0000-0000-0000-000000000002','customer',pg_catalog.jsonb_build_object('name','LOCAL-6','phone','85987654321'),'fulfillment',pg_catalog.jsonb_build_object('type','pickup'),'items',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('productId',(:'product'::jsonb#>>'{product,id}')::integer,'saleType','unit','quantity',1)))) as created \gset
select id as order_id from private.orders where idempotency_key='96000000-0000-0000-0000-000000000002' \gset
reset role;
select pg_temp.assert_true(not has_table_privilege('catalog_api_local','private.orders','select,insert,update,delete'),'01 order CRUD denied');
select pg_temp.assert_true(not has_table_privilege('catalog_api_local','private.order_items','select,insert,update,delete'),'02 item CRUD denied');
select pg_temp.assert_true(has_function_privilege('catalog_api_local','api.local6_admin_orders_list(uuid,text,integer,integer,text,date,date)','execute'),'03 narrow list granted');
set local role catalog_api_local;
select pg_temp.assert_true((api.local6_admin_orders_list('96000000-0000-0000-0000-000000000001',null,100,0,'active',null,null)->>'totalCount')::int>=1 and api.local6_admin_orders_list('96000000-0000-0000-0000-000000000001',null,100,0,'active',null,null)->'orders' @> pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id',:'order_id'::bigint)),'04 list active');
select pg_temp.assert_true(api.local6_admin_order_detail('96000000-0000-0000-0000-000000000001',:'order_id'::bigint)->>'status'='pending','05 detail');
select api.local6_admin_order_transition('96000000-0000-0000-0000-000000000001',:'order_id'::bigint,1,'confirm') as confirmed \gset
select pg_temp.assert_true(:'confirmed'::jsonb->>'status'='confirmed' and (:'confirmed'::jsonb->>'version')::int=2,'06 transition and version');
select set_config('test.order_id',:'order_id',true);
do $$ begin perform api.local6_admin_order_transition('96000000-0000-0000-0000-000000000001',current_setting('test.order_id')::bigint,1,'cancel'); raise exception 'expected stale'; exception when serialization_failure then raise notice 'PASS: 07 stale denied'; end $$;
reset role;
select pg_temp.assert_true((select actor_user_id='96000000-0000-0000-0000-000000000001' from private.audit_log where entity_type='order' and action='order.lifecycle.confirm' order by id desc limit 1),'08 actor audit');
set local role catalog_owner; update private.local_admin_identities set is_active=false where id='96000000-0000-0000-0000-000000000001'; reset role;
set local role catalog_api_local;
do $$ begin perform api.local6_admin_orders_list('96000000-0000-0000-0000-000000000001'); raise exception 'expected inactive'; exception when insufficient_privilege then raise notice 'PASS: 09 inactive denied'; end $$;
reset role;
rollback;

\set ON_ERROR_STOP on
begin;
create function pg_temp.assert_true(condition boolean, label text) returns void language plpgsql as $$
begin if condition is not true then raise exception 'LOCAL-5 assertion failed: %', label; end if; raise notice 'PASS: %', label; end $$;

set local role catalog_owner;
select private.local1_create_category('LOCAL-5 Test');
select private.local1_create_product('{"slug":"local-5-unit","name":"LOCAL-5 Product","categoryId":"local-5-test","isAvailable":true,"isFeatured":false,"saleType":"unit","priceCents":700,"properties":[]}'::jsonb);
select private.local1_change_product_lifecycle((select id from private.products where slug='local-5-unit'),1,'publish');
select private.local1_update_inventory((select id from private.products where slug='local-5-unit'),1,'tracked',20);
reset role;
select id as product_id from private.products where slug='local-5-unit' \gset

select pg_temp.assert_true(not has_function_privilege('catalog_runtime_api','api.create_order(jsonb)','execute'), '01 runtime unprotected create denied');
select pg_temp.assert_true(has_function_privilege('catalog_runtime_api','api.local5_create_order(jsonb,bytea,integer,integer,integer)','execute'), '02 runtime protected create granted');
select pg_temp.assert_true(not has_table_privilege('catalog_runtime_api','private.local_order_rate_limits','select,insert,update,delete'), '03 limiter table private');
select pg_temp.assert_true(api.local5_canonical_phone('(85) 98765-4321')='85987654321', '04 canonical phone helper');

set local role catalog_runtime_api;
select api.local5_create_order(jsonb_build_object('idempotencyKey','95000000-0000-0000-0000-000000000001','customer',jsonb_build_object('name','LOCAL-5','phone','(85) 98765-4321'),'fulfillment',jsonb_build_object('type','pickup'),'items',jsonb_build_array(jsonb_build_object('productId',:product_id,'saleType','unit','quantity',2))),decode(repeat('15',32),'hex'),50,1,900) as created \gset
reset role;
select pg_temp.assert_true((:'created'::jsonb->>'rateLimited')::boolean=false and (:'created'::jsonb->>'replay')::boolean=false, '05 protected create success');
select pg_temp.assert_true((select total_cents=1400 from private.orders where idempotency_key='95000000-0000-0000-0000-000000000001'), '06 server pricing preserved');
select count(*) as before_replay from private.local_order_rate_limits \gset
set local role catalog_runtime_api;
select api.local5_create_order(jsonb_build_object('idempotencyKey','95000000-0000-0000-0000-000000000001','customer',jsonb_build_object('name','LOCAL-5','phone','85987654321'),'fulfillment',jsonb_build_object('type','pickup'),'items',jsonb_build_array(jsonb_build_object('productId',:product_id,'saleType','unit','quantity',2))),decode(repeat('15',32),'hex'),50,1,900) as replay \gset
reset role;
select pg_temp.assert_true((:'replay'::jsonb->>'replay')::boolean and (select count(*) from private.local_order_rate_limits)=:before_replay, '07 replay consumes no quota');
select set_config('local5.product_id', :'product_id', true);

do $$ begin
  set local role catalog_runtime_api;
  perform api.local5_create_order(jsonb_build_object('idempotencyKey','95000000-0000-0000-0000-000000000001','customer',jsonb_build_object('name','CHANGED','phone','85987654321'),'fulfillment',jsonb_build_object('type','pickup'),'items',jsonb_build_array(jsonb_build_object('productId',current_setting('local5.product_id')::integer,'saleType','unit','quantity',2))),decode(repeat('15',32),'hex'),50,1,900);
  raise exception 'changed material accepted';
exception when sqlstate '22023' then
  if sqlerrm <> 'IDEMPOTENCY_KEY_REUSED' then raise; end if;
end $$;
select pg_temp.assert_true(true, '08 changed material rejected');

set local role catalog_runtime_api;
select api.local5_create_order(jsonb_build_object('idempotencyKey','95000000-0000-0000-0000-000000000002','customer',jsonb_build_object('name','LOCAL-5','phone','85987654321'),'fulfillment',jsonb_build_object('type','pickup'),'items',jsonb_build_array(jsonb_build_object('productId',:product_id,'saleType','unit','quantity',1))),decode(repeat('15',32),'hex'),50,1,900) as limited_n \gset
select api.local5_create_order(jsonb_build_object('idempotencyKey','95000000-0000-0000-0000-000000000003','customer',jsonb_build_object('name','LOCAL-5','phone','85987654321'),'fulfillment',jsonb_build_object('type','pickup'),'items',jsonb_build_array(jsonb_build_object('productId',:product_id,'saleType','unit','quantity',1))),decode(repeat('15',32),'hex'),50,1,900) as limited_next \gset
reset role;
select pg_temp.assert_true((:'limited_n'::jsonb->>'rateLimited')::boolean and (:'limited_next'::jsonb->>'rateLimited')::boolean, '09 N and N+1 remain limited');
select pg_temp.assert_true((select request_count=3 from private.local_order_rate_limits where bucket_type='phone' and bucket_key=decode(repeat('15',32),'hex')), '10 blocked counter persists');
select pg_temp.assert_true((select count(*)=1 from private.orders where idempotency_key::text like '95000000-0000-0000-0000-%'), '11 blocked requests create no orders');
select pg_temp.assert_true((select data_type='bytea' from information_schema.columns where table_schema='private' and table_name='local_order_rate_limits' and column_name='bucket_key'), '12 limiter key is opaque bytea');

set local role catalog_owner;
delete from private.local_order_rate_limits;
reset role;
set local role catalog_runtime_api;
select api.local5_create_order(jsonb_build_object('idempotencyKey','95000000-0000-0000-0000-000000000004','customer',jsonb_build_object('name','LOCAL-5','phone','(11) 91234-5678'),'fulfillment',jsonb_build_object('type','pickup'),'items',jsonb_build_array(jsonb_build_object('productId',:product_id,'saleType','unit','quantity',1))),decode(repeat('16',32),'hex'),1,5,900);
select api.local5_create_order(jsonb_build_object('idempotencyKey','95000000-0000-0000-0000-000000000005','customer',jsonb_build_object('name','LOCAL-5','phone','(21) 91234-5678'),'fulfillment',jsonb_build_object('type','pickup'),'items',jsonb_build_array(jsonb_build_object('productId',:product_id,'saleType','unit','quantity',1))),decode(repeat('17',32),'hex'),1,5,900) as global_limited \gset
reset role;
select pg_temp.assert_true((:'global_limited'::jsonb->>'globalLimited')::boolean, '13 global bucket enforced');

set local role catalog_owner;
update private.local_order_rate_limits set window_started_at=window_started_at-interval '2 days';
select api.local5_order_rate_limit_cleanup(86400) as cleaned \gset
reset role;
select pg_temp.assert_true(:cleaned::integer > 0, '14 expired bucket cleanup');
select pg_temp.assert_true((select count(*)=2 from private.orders where idempotency_key in ('95000000-0000-0000-0000-000000000001','95000000-0000-0000-0000-000000000004')), '15 audit/idempotency creation count');
rollback;

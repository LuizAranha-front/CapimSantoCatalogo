begin;
select no_plan();

select has_function('api','admin_list_orders',array['text','integer','integer','text','date','date']);
select has_function('api','admin_get_order',array['bigint']);
select has_function('api','admin_change_order_lifecycle',array['bigint','bigint','text']);
select volatility_is('api','admin_list_orders',array['text','integer','integer','text','date','date'],'stable');
select volatility_is('api','admin_get_order',array['bigint'],'stable');
select volatility_is('api','admin_change_order_lifecycle',array['bigint','bigint','text'],'volatile');
select ok((select prosecdef from pg_proc where oid='api.admin_list_orders(text,integer,integer,text,date,date)'::regprocedure),'list is definer');
select ok((select prosecdef from pg_proc where oid='api.admin_get_order(bigint)'::regprocedure),'get is definer');
select ok((select prosecdef from pg_proc where oid='api.admin_change_order_lifecycle(bigint,bigint,text)'::regprocedure),'lifecycle is definer');
select ok((select proconfig @> array['search_path=""'] from pg_proc where oid='api.admin_change_order_lifecycle(bigint,bigint,text)'::regprocedure),'lifecycle search_path empty');
select ok(position('private.require_active_admin()' in pg_get_functiondef('api.admin_list_orders(text,integer,integer,text,date,date)'::regprocedure))>0,'list requires active admin');
select ok(position('private.require_active_admin()' in pg_get_functiondef('api.admin_get_order(bigint)'::regprocedure))>0,'get requires active admin');
select ok(position('private.require_active_admin()' in pg_get_functiondef('api.admin_change_order_lifecycle(bigint,bigint,text)'::regprocedure))>0,'lifecycle requires active admin');
select ok(not has_function_privilege('public','api.admin_list_orders(text,integer,integer,text,date,date)','execute'),'PUBLIC cannot list');
select ok(not has_function_privilege('anon','api.admin_get_order(bigint)','execute'),'anon cannot get');
select ok(not has_function_privilege('anon','api.admin_change_order_lifecycle(bigint,bigint,text)','execute'),'anon cannot mutate');
select ok(has_function_privilege('authenticated','api.admin_list_orders(text,integer,integer,text,date,date)','execute'),'authenticated can invoke list boundary');
select ok(not has_function_privilege('authenticated','private.admin_order_result(private.orders)','execute'),'detail serializer stays private');

insert into auth.users(id,email) values
 ('80000000-0000-0000-0000-000000000001','order-admin@test.local'),
 ('80000000-0000-0000-0000-000000000002','order-inactive@test.local'),
 ('80000000-0000-0000-0000-000000000003','order-user@test.local');
insert into private.admin_users(user_id,role,is_active) values
 ('80000000-0000-0000-0000-000000000001','admin',true),
 ('80000000-0000-0000-0000-000000000002','admin',false);
insert into private.categories(id,name,normalized_name,sort_order)
values ('admin-order-test','Admin Order Test','admin-order-test',980000);
insert into private.products(
 id,sku,slug,name,category_id,status,is_available,is_featured,sale_type,price_mode,price_cents,currency
) values
 (930001,'AO-BULK','ao-bulk','Admin Bulk','admin-order-test','active',true,false,'bulk','per_kg',10000,'BRL'),
 (930002,'AO-UNIT','ao-unit','Admin Unit','admin-order-test','active',true,false,'unit','per_unit',500,'BRL'),
 (930003,'AO-LOW','ao-low','Admin Low','admin-order-test','active',true,false,'unit','per_unit',100,'BRL'),
 (930004,'AO-RESTORE','ao-restore','Admin Restore','admin-order-test','active',true,false,'unit','per_unit',100,'BRL'),
 (930005,'AO-SKIP','ao-skip','Admin Skip','admin-order-test','active',true,false,'unit','per_unit',100,'BRL');
insert into private.inventory(product_id,tracking_mode,available_quantity,version) values
 (930001,'tracked',1000,1),(930002,'untracked',null,1),(930003,'tracked',1,1),
 (930004,'tracked',400,5),(930005,'tracked',10,1);

insert into private.orders(
 public_code,idempotency_key,request_hash,status,customer_name,customer_phone,fulfillment_type,
 delivery_street,delivery_number,delivery_neighborhood,notes,total_cents,version,created_at,updated_at
) values
 ('13000000-0000-0000-0000-000000000001','13000000-0000-0000-0000-000000000011','h1','pending','Tracked Customer','85911111111','delivery','Rua Privada','10','Centro','Nota privada',5000,1,'2026-01-01 10:00Z','2026-01-01 10:00Z'),
 ('13000000-0000-0000-0000-000000000002','13000000-0000-0000-0000-000000000012','h2','pending','Untracked Customer','85922222222','pickup',null,null,null,null,1000,1,'2026-01-02 10:00Z','2026-01-02 10:00Z'),
 ('13000000-0000-0000-0000-000000000003','13000000-0000-0000-0000-000000000013','h3','pending','Low Customer','85933333333','pickup',null,null,null,null,200,1,'2026-01-03 10:00Z','2026-01-03 10:00Z'),
 ('13000000-0000-0000-0000-000000000004','13000000-0000-0000-0000-000000000014','h4','pending','Cancel Pending','85944444444','pickup',null,null,null,null,500,1,'2026-01-04 10:00Z','2026-01-04 10:00Z'),
 ('13000000-0000-0000-0000-000000000005','13000000-0000-0000-0000-000000000015','h5','confirmed','Complete Customer','85955555555','pickup',null,null,null,null,100,2,'2026-01-05 10:00Z','2026-01-05 10:00Z'),
 ('13000000-0000-0000-0000-000000000006','13000000-0000-0000-0000-000000000016','h6','confirmed','Restore Customer','85966666666','pickup',null,null,null,null,100,2,'2026-01-06 10:00Z','2026-01-06 10:00Z'),
 ('13000000-0000-0000-0000-000000000007','13000000-0000-0000-0000-000000000017','h7','pending','Skip Customer','85977777777','pickup',null,null,null,null,100,1,'2026-01-07 10:00Z','2026-01-07 10:00Z');

insert into private.order_items(order_id,product_id,product_name,product_sku,sale_type,weight_grams,quantity,selection_price_cents,line_total_cents,inventory_quantity,inventory_tracking_mode)
values
 ((select id from private.orders where request_hash='h1'),930001,'Admin Bulk','AO-BULK','bulk',200,1,2000,2000,200,null),
 ((select id from private.orders where request_hash='h1'),930001,'Admin Bulk','AO-BULK','bulk',300,1,3000,3000,300,null),
 ((select id from private.orders where request_hash='h2'),930002,'Admin Unit','AO-UNIT','unit',null,2,500,1000,2,null),
 ((select id from private.orders where request_hash='h3'),930003,'Admin Low','AO-LOW','unit',null,2,100,200,2,null),
 ((select id from private.orders where request_hash='h4'),930002,'Admin Unit','AO-UNIT','unit',null,1,500,500,1,null),
 ((select id from private.orders where request_hash='h5'),930002,'Admin Unit','AO-UNIT','unit',null,1,100,100,1,'untracked'),
 ((select id from private.orders where request_hash='h6'),930004,'Admin Restore','AO-RESTORE','unit',null,1,100,100,1,'tracked'),
 ((select id from private.orders where request_hash='h7'),930005,'Admin Skip','AO-SKIP','unit',null,1,100,100,1,null);

select set_config('test.h1_id',(select id::text from private.orders where request_hash='h1'),true);
select set_config('test.h2_id',(select id::text from private.orders where request_hash='h2'),true);
select set_config('test.h3_id',(select id::text from private.orders where request_hash='h3'),true);
select set_config('test.h4_id',(select id::text from private.orders where request_hash='h4'),true);
select set_config('test.h5_id',(select id::text from private.orders where request_hash='h5'),true);
select set_config('test.h6_id',(select id::text from private.orders where request_hash='h6'),true);
select set_config('test.h7_id',(select id::text from private.orders where request_hash='h7'),true);

set local role anon;
select throws_ok($$select api.admin_list_orders()$$,'42501',null,'anon denied list');
select throws_ok($$select api.admin_get_order(1)$$,'42501',null,'anon denied get');
select throws_ok($$select api.admin_change_order_lifecycle(1,1,'confirm')$$,'42501',null,'anon denied lifecycle');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"80000000-0000-0000-0000-000000000003","role":"authenticated"}',true);
select throws_ok($$select api.admin_list_orders()$$,'42501','ACTIVE_ADMIN_REQUIRED','non-admin denied');
select set_config('request.jwt.claims','{"sub":"80000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select throws_ok($$select api.admin_get_order(1)$$,'42501','ACTIVE_ADMIN_REQUIRED','inactive admin denied');
select set_config('request.jwt.claims','{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',true);

select set_config('test.order_list',api.admin_list_orders()::text,true);
select set_config('test.order_page',api.admin_list_orders(null,1,0)::text,true);
select set_config('test.pending_list',api.admin_list_orders('pending',100,0)::text,true);
select is((current_setting('test.order_list')::jsonb->>'totalCount')::bigint,7::bigint,'list total count');
select is(jsonb_array_length(current_setting('test.order_page')::jsonb->'orders'),1,'limit one');
select is(current_setting('test.order_page')::jsonb#>>'{orders,0,customerName}','Skip Customer','newest order first');
select is((current_setting('test.pending_list')::jsonb->>'totalCount')::bigint,5::bigint,'filtered total count');
select ok(not ((current_setting('test.order_list')::jsonb#>'{orders,0}') ?| array['customerPhone','phone','street','number','neighborhood','complement','notes','idempotencyKey','requestHash']),'list minimizes PII');
select throws_ok($$select api.admin_list_orders(null,0,0)$$,'22023','INVALID_ORDER_PAGINATION','limit zero rejected');
select throws_ok($$select api.admin_list_orders(null,101,0)$$,'22023','INVALID_ORDER_PAGINATION','limit above max rejected');
select throws_ok($$select api.admin_list_orders(null,50,-1)$$,'22023','INVALID_ORDER_PAGINATION','negative offset rejected');
select throws_ok($$select api.admin_list_orders('other',50,0)$$,'22023','INVALID_ORDER_STATUS_FILTER','bad status rejected');
select lives_ok($$select api.admin_list_orders('confirmed',100,0)$$,'confirmed filter accepted');
select lives_ok($$select api.admin_list_orders('cancelled',100,0)$$,'cancelled filter accepted');
select lives_ok($$select api.admin_list_orders('completed',100,0)$$,'completed filter accepted');

select set_config('test.detail',api.admin_get_order(current_setting('test.h1_id')::bigint)::text,true);
select is(current_setting('test.detail')::jsonb#>>'{customer,phone}','85911111111','detail includes operational phone');
select is(current_setting('test.detail')::jsonb#>>'{fulfillment,street}','Rua Privada','detail includes address');
select is(current_setting('test.detail')::jsonb->>'notes','Nota privada','detail includes notes');
select is(current_setting('test.detail')::jsonb#>>'{items,0,productSku}','AO-BULK','detail includes SKU');
select ok(not (current_setting('test.detail')::jsonb ?| array['idempotencyKey','requestHash']),'detail excludes idempotency internals');
select throws_ok($$select api.admin_get_order(0)$$,'22023','INVALID_ORDER_ID','invalid order id');
select throws_ok($$select api.admin_get_order(999999)$$,'P0001','ORDER_NOT_FOUND','missing order');

-- Current price changes, but confirmation must preserve the financial snapshot.
reset role;
update private.products set price_cents=99999 where id=930001;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select set_config('test.confirm',api.admin_change_order_lifecycle(current_setting('test.h1_id')::bigint,1,'confirm')::text,true);
select is(current_setting('test.confirm')::jsonb->>'status','confirmed','tracked order confirmed');
select is((current_setting('test.confirm')::jsonb->>'version')::bigint,2::bigint,'confirm increments order version');
select is((current_setting('test.confirm')::jsonb->>'totalCents')::bigint,5000::bigint,'confirm does not reprice total');
select is((current_setting('test.confirm')::jsonb#>>'{items,0,selectionPriceCents}')::bigint,2000::bigint,'selection snapshot unchanged');
reset role;
select is((select available_quantity from private.inventory where product_id=930001),500,'aggregate demand decremented once');
select is((select version from private.inventory where product_id=930001),2::bigint,'multiple lines increment inventory version once');
select is((select count(distinct inventory_tracking_mode) from private.order_items where order_id=(select id from private.orders where request_hash='h1')),1::bigint,'tracking snapshot consistent');
select is((select min(inventory_tracking_mode) from private.order_items where order_id=(select id from private.orders where request_hash='h1')),'tracked','tracked snapshot recorded');
select is((select count(*) from private.audit_log where action='order.lifecycle.confirm' and entity_id=(select id::text from private.orders where request_hash='h1')),1::bigint,'one confirm audit');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select set_config('test.untracked',api.admin_change_order_lifecycle(current_setting('test.h2_id')::bigint,1,'confirm')::text,true);
reset role;
select is((select version from private.inventory where product_id=930002),1::bigint,'untracked inventory version unchanged');
select is((select inventory_tracking_mode from private.order_items where order_id=(select id from private.orders where request_hash='h2')),'untracked','untracked snapshot recorded');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
reset role;
update private.products set status='inactive' where id=930003;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select throws_ok($$select api.admin_change_order_lifecycle(current_setting('test.h3_id')::bigint,1,'confirm')$$,'P0001','PRODUCT_NOT_PUBLIC','inactive product blocks confirm');
reset role;
update private.products set status='active',is_available=false where id=930003;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select throws_ok($$select api.admin_change_order_lifecycle(current_setting('test.h3_id')::bigint,1,'confirm')$$,'P0001','PRODUCT_UNAVAILABLE','unavailable product blocks confirm');
reset role;
update private.products set is_available=true,sale_type='bulk',price_mode='per_kg' where id=930003;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select throws_ok($$select api.admin_change_order_lifecycle(current_setting('test.h3_id')::bigint,1,'confirm')$$,'P0001','SALE_TYPE_MISMATCH','changed sale type blocks confirm');
reset role;
update private.products set sale_type='unit',price_mode='per_unit' where id=930003;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select throws_ok($$select api.admin_change_order_lifecycle(current_setting('test.h3_id')::bigint,1,'confirm')$$,'P0001','INSUFFICIENT_STOCK','insufficient stock fails');
reset role;
select is((select status from private.orders where request_hash='h3'),'pending','failed confirm leaves pending');
select is((select version from private.inventory where product_id=930003),1::bigint,'failed confirm leaves inventory version');
select is((select inventory_tracking_mode from private.order_items where order_id=(select id from private.orders where request_hash='h3')),null,'failed confirm leaves tracking null');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select set_config('test.pending_cancel',api.admin_change_order_lifecycle(current_setting('test.h4_id')::bigint,1,'cancel')::text,true);
reset role;
select is((select version from private.inventory where product_id=930002),1::bigint,'pending cancel leaves inventory');
select is((select inventory_tracking_mode from private.order_items where order_id=(select id from private.orders where request_hash='h4')),null,'pending cancel leaves tracking null');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select set_config('test.complete',api.admin_change_order_lifecycle(current_setting('test.h5_id')::bigint,2,'complete')::text,true);
reset role;
select is(current_setting('test.complete')::jsonb->>'status','completed','confirmed completes');
select is((select version from private.inventory where product_id=930002),1::bigint,'complete leaves inventory unchanged');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select set_config('test.restore',api.admin_change_order_lifecycle(current_setting('test.h6_id')::bigint,2,'cancel')::text,true);
reset role;
select is((select available_quantity from private.inventory where product_id=930004),401,'confirmed cancel restores exact demand');
select is((select version from private.inventory where product_id=930004),6::bigint,'restore increments inventory version once');
select is((select status from private.orders where request_hash='h6'),'cancelled','confirmed order cancelled');

-- Confirm tracked, switch fixture to untracked, then cancel without inventing stock.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select api.admin_change_order_lifecycle(current_setting('test.h7_id')::bigint,1,'confirm');
reset role;
update private.inventory set tracking_mode='untracked',available_quantity=null,version=version+1 where product_id=930005;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select api.admin_change_order_lifecycle(current_setting('test.h7_id')::bigint,2,'cancel');
reset role;
select is((select tracking_mode from private.inventory where product_id=930005),'untracked','restore skip preserves untracked');
select is((select available_quantity from private.inventory where product_id=930005),null,'restore skip invents no quantity');
select ok((select after_data->'inventoryRestoreSkipped' @> '[{"productId":930005,"operation":"restore_skipped","reason":"CURRENT_INVENTORY_UNTRACKED"}]'::jsonb from private.audit_log where action='order.lifecycle.cancel' and entity_id=(select id::text from private.orders where request_hash='h7')),'restore skip audited');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select throws_ok($$select api.admin_change_order_lifecycle(current_setting('test.h1_id')::bigint,1,'cancel')$$,'40001','ORDER_STALE','old version cannot restore twice');
select throws_ok($$select api.admin_change_order_lifecycle(current_setting('test.h6_id')::bigint,3,'cancel')$$,'22023','INVALID_ORDER_TRANSITION','cancelled current state rejects transition');
select throws_ok($$select api.admin_change_order_lifecycle(0,1,'confirm')$$,'22023','INVALID_ORDER_ID','lifecycle invalid id');
select throws_ok($$select api.admin_change_order_lifecycle(999999,1,'confirm')$$,'P0001','ORDER_NOT_FOUND','lifecycle missing order');
select throws_ok($$select api.admin_change_order_lifecycle(current_setting('test.h1_id')::bigint,1,'publish')$$,'22023','INVALID_ORDER_ACTION','invented action rejected');
reset role;

select ok(not exists(select 1 from private.audit_log where action like 'order.lifecycle.%' and (coalesce(before_data,'{}')::text||coalesce(after_data,'{}')::text) ~ 'Tracked Customer|85911111111|Rua Privada|Nota privada'),'lifecycle audit excludes PII');
select ok(not has_table_privilege('authenticated','private.orders','select'),'authenticated still cannot read orders directly');
select ok(not has_table_privilege('authenticated','private.inventory','update'),'authenticated still cannot update inventory directly');

select * from finish();
rollback;

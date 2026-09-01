begin;
select no_plan();

select has_table('private', 'orders', 'private.orders exists');
select has_table('private', 'order_items', 'private.order_items exists');
select has_pk('private', 'orders', 'orders has primary key');
select has_pk('private', 'order_items', 'order_items has primary key');
select has_fk('private', 'order_items', 'order_items has foreign keys');

select is(
  (select count(*) from pg_constraint where conrelid = 'private.order_items'::regclass and contype = 'f'),
  2::bigint,
  'order_items has order and product foreign keys'
);
select is(
  (select confdeltype from pg_constraint where conrelid = 'private.order_items'::regclass and conname = 'order_items_order_id_fkey'),
  'c'::"char",
  'order delete cascades only for internal maintenance'
);
select is(
  (select confdeltype from pg_constraint where conrelid = 'private.order_items'::regclass and conname = 'order_items_product_id_fkey'),
  'n'::"char",
  'product delete preserves snapshot and nulls product_id'
);
select is(
  (select count(*) from pg_constraint where conrelid = 'private.orders'::regclass and contype = 'u'),
  2::bigint,
  'public code and idempotency key are unique'
);

insert into private.categories(id, name, normalized_name, sort_order)
values ('orders-test', 'Orders Test', 'orders-test', 999);
insert into private.products(
  id, sku, slug, name, category_id, status, is_available, is_featured,
  sale_type, price_mode, price_cents, currency
) values (
  910, 'ORDER-TEST', 'order-test', 'Order Test Product', 'orders-test',
  'active', true, false, 'bulk', 'per_kg', 14000, 'BRL'
);

insert into private.orders(
  idempotency_key, request_hash, customer_name, customer_phone, fulfillment_type
) values (
  '10000000-0000-0000-0000-000000000001', 'hash-one', 'Cliente Teste',
  '98999999999', 'pickup'
);

select ok(
  (select public_code is not null from private.orders where idempotency_key = '10000000-0000-0000-0000-000000000001'),
  'public code is generated server-side'
);
select is(
  (select status from private.orders where idempotency_key = '10000000-0000-0000-0000-000000000001'),
  'pending',
  'initial status is pending'
);
select is(
  (select total_cents from private.orders where idempotency_key = '10000000-0000-0000-0000-000000000001'),
  0::bigint,
  'initial total is zero'
);
select is(
  (select version from private.orders where idempotency_key = '10000000-0000-0000-0000-000000000001'),
  1::bigint,
  'initial version is one'
);

select throws_ok(
  $$insert into private.orders(idempotency_key,request_hash,customer_name,customer_phone,fulfillment_type)
    values('10000000-0000-0000-0000-000000000002','hash','   ','98999999999','pickup')$$,
  '23514', null, 'customer name cannot be whitespace'
);
select throws_ok(
  $$insert into private.orders(idempotency_key,request_hash,customer_name,customer_phone,fulfillment_type)
    values('10000000-0000-0000-0000-000000000003','hash','Cliente','1234567','pickup')$$,
  '23514', null, 'customer phone minimum is enforced'
);
select throws_ok(
  $$insert into private.orders(idempotency_key,request_hash,customer_name,customer_phone,fulfillment_type)
    values('10000000-0000-0000-0000-000000000004','hash','Cliente','98999999999','shipping')$$,
  '23514', null, 'fulfillment type is constrained'
);
select throws_ok(
  $$insert into private.orders(idempotency_key,request_hash,customer_name,customer_phone,fulfillment_type,delivery_street)
    values('10000000-0000-0000-0000-000000000005','hash','Cliente','98999999999','pickup','Rua A')$$,
  '23514', null, 'pickup requires all delivery fields null'
);
select throws_ok(
  $$insert into private.orders(idempotency_key,request_hash,customer_name,customer_phone,fulfillment_type)
    values('10000000-0000-0000-0000-000000000006','hash','Cliente','98999999999','delivery')$$,
  '23514', null, 'delivery requires street number and neighborhood'
);
select lives_ok(
  $$insert into private.orders(idempotency_key,request_hash,customer_name,customer_phone,fulfillment_type,delivery_street,delivery_number,delivery_neighborhood)
    values('10000000-0000-0000-0000-000000000007','hash','Cliente','98999999999','delivery','Rua A','10','Centro')$$,
  'valid delivery is accepted'
);
select throws_ok(
  $$insert into private.orders(idempotency_key,request_hash,customer_name,customer_phone,fulfillment_type,notes)
    values('10000000-0000-0000-0000-000000000008','hash','Cliente','98999999999','pickup',repeat('x',501))$$,
  '23514', null, 'notes maximum is enforced'
);
select throws_ok(
  $$insert into private.orders(idempotency_key,request_hash,customer_name,customer_phone,fulfillment_type,total_cents)
    values('10000000-0000-0000-0000-000000000009','hash','Cliente','98999999999','pickup',-1)$$,
  '23514', null, 'negative order total is rejected'
);
select throws_ok(
  $$insert into private.orders(idempotency_key,request_hash,status,customer_name,customer_phone,fulfillment_type)
    values('10000000-0000-0000-0000-000000000010','hash','unknown','Cliente','98999999999','pickup')$$,
  '23514', null, 'unknown order status is rejected'
);
select throws_ok(
  $$insert into private.orders(idempotency_key,request_hash,customer_name,customer_phone,fulfillment_type)
    values('10000000-0000-0000-0000-000000000001','other-hash','Cliente','98999999999','pickup')$$,
  '23505', null, 'idempotency key is unique'
);

insert into private.order_items(
  order_id, product_id, product_name, product_sku, sale_type, weight_grams,
  quantity, selection_price_cents, line_total_cents, inventory_quantity
) select id, 910, 'Order Test Product', 'ORDER-TEST', 'bulk', 100,
  2, 1400, 2800, 200
from private.orders where idempotency_key = '10000000-0000-0000-0000-000000000001';

select ok(
  (select inventory_tracking_mode is null from private.order_items limit 1),
  'pending item can have null inventory tracking mode'
);
select throws_ok(
  $$insert into private.order_items(order_id,product_name,product_sku,sale_type,weight_grams,quantity,selection_price_cents,line_total_cents,inventory_quantity)
    select id,'P','S','bulk',75,1,1,1,75 from private.orders limit 1$$,
  '23514', null, 'bulk weight must follow minimum and step'
);
select throws_ok(
  $$insert into private.order_items(order_id,product_name,product_sku,sale_type,weight_grams,quantity,selection_price_cents,line_total_cents,inventory_quantity)
    select id,'P','S','unit',50,1,1,1,1 from private.orders limit 1$$,
  '23514', null, 'unit must omit weight'
);
select throws_ok(
  $$insert into private.order_items(order_id,product_name,product_sku,sale_type,quantity,selection_price_cents,line_total_cents,inventory_quantity)
    select id,'P','S','unit',0,1,0,1 from private.orders limit 1$$,
  '23514', null, 'quantity must be positive'
);
select throws_ok(
  $$insert into private.order_items(order_id,product_name,product_sku,sale_type,quantity,selection_price_cents,line_total_cents,inventory_quantity)
    select id,'P','S','unit',1,-1,-1,1 from private.orders limit 1$$,
  '23514', null, 'selection price cannot be negative'
);
select throws_ok(
  $$insert into private.order_items(order_id,product_name,product_sku,sale_type,quantity,selection_price_cents,line_total_cents,inventory_quantity)
    select id,'P','S','unit',2,10,19,2 from private.orders limit 1$$,
  '23514', null, 'line total must equal price times quantity'
);
select throws_ok(
  $$insert into private.order_items(order_id,product_name,product_sku,sale_type,weight_grams,quantity,selection_price_cents,line_total_cents,inventory_quantity)
    select id,'P','S','bulk',100,2,10,20,199 from private.orders limit 1$$,
  '23514', null, 'inventory quantity must equal bulk demand'
);
select throws_ok(
  $$insert into private.order_items(order_id,product_name,product_sku,sale_type,quantity,selection_price_cents,line_total_cents,inventory_quantity,inventory_tracking_mode)
    select id,'P','S','unit',1,1,1,1,'other' from private.orders limit 1$$,
  '23514', null, 'tracking mode is constrained when present'
);

with cases(current_status, next_status, expected) as (values
  ('pending','pending',false), ('pending','confirmed',true),
  ('pending','cancelled',true), ('pending','completed',false),
  ('confirmed','pending',false), ('confirmed','confirmed',false),
  ('confirmed','cancelled',true), ('confirmed','completed',true),
  ('cancelled','pending',false), ('cancelled','confirmed',false),
  ('cancelled','cancelled',false), ('cancelled','completed',false),
  ('completed','pending',false), ('completed','confirmed',false),
  ('completed','cancelled',false), ('completed','completed',false)
)
select is(
  private.is_valid_order_transition(current_status, next_status),
  expected,
  current_status || ' -> ' || next_status
) from cases;

select is(private.calculate_order_selection_price_cents('unit', 1234, null), 1234::bigint, 'unit price is exact');
select is(private.calculate_order_selection_price_cents('bulk', 14000, 50), 700::bigint, 'bulk 50g parity');
select is(private.calculate_order_selection_price_cents('bulk', 14000, 100), 1400::bigint, 'bulk 100g parity');
select is(private.calculate_order_selection_price_cents('bulk', 14000, 250), 3500::bigint, 'bulk 250g parity');
select is(private.calculate_order_selection_price_cents('bulk', 14000, 500), 7000::bigint, 'bulk 500g parity');
select is(private.calculate_order_selection_price_cents('bulk', 14000, 1000), 14000::bigint, 'bulk 1000g parity');
select is(private.calculate_order_selection_price_cents('bulk', 10, 50), 1::bigint, 'positive half rounds like Math.round');
select is(private.calculate_order_selection_price_cents('bulk', 999, 50), 50::bigint, 'fractional cent rounds like Math.round');
select throws_ok(
  $$select private.calculate_order_selection_price_cents('unit',-1,null)$$,
  '22023', 'INVALID_ORDER_PRICE_CENTS', 'negative price is rejected'
);
select throws_ok(
  $$select private.calculate_order_selection_price_cents('bulk',100,75)$$,
  '22023', 'INVALID_ORDER_BULK_WEIGHT', 'invalid bulk weight is rejected'
);
select throws_ok(
  $$select private.calculate_order_selection_price_cents('other',100,null)$$,
  '22023', 'INVALID_ORDER_SALE_TYPE', 'unknown sale type is rejected'
);

select is(
  private.order_audit_json((select orders from private.orders orders where idempotency_key = '10000000-0000-0000-0000-000000000001')),
  jsonb_build_object(
    'id', (select id from private.orders where idempotency_key = '10000000-0000-0000-0000-000000000001'),
    'publicCode', (select public_code from private.orders where idempotency_key = '10000000-0000-0000-0000-000000000001'),
    'status', 'pending', 'totalCents', 0, 'fulfillmentType', 'pickup', 'version', 1
  ),
  'audit serializer contains only approved metadata'
);
select is(
  private.order_audit_json((select orders from private.orders orders where idempotency_key = '10000000-0000-0000-0000-000000000001'))
    ?| array['customerName','customerPhone','street','number','neighborhood','complement','notes',
             'customer_name','customer_phone','delivery_street','delivery_number',
             'delivery_neighborhood','delivery_complement'],
  false,
  'audit serializer excludes PII and notes'
);

select ok((select relrowsecurity from pg_class where oid = 'private.orders'::regclass), 'orders RLS enabled');
select ok((select relforcerowsecurity from pg_class where oid = 'private.orders'::regclass), 'orders FORCE RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'private.order_items'::regclass), 'order_items RLS enabled');
select ok((select relforcerowsecurity from pg_class where oid = 'private.order_items'::regclass), 'order_items FORCE RLS enabled');
select ok(not has_table_privilege('anon','private.orders','SELECT'), 'anon cannot select orders');
select ok(not has_table_privilege('anon','private.orders','INSERT'), 'anon cannot insert orders');
select ok(not has_table_privilege('authenticated','private.orders','UPDATE'), 'authenticated cannot update orders');
select ok(not has_table_privilege('authenticated','private.orders','DELETE'), 'authenticated cannot delete orders');
select ok(not has_table_privilege('anon','private.order_items','SELECT'), 'anon cannot select order items');
select ok(not has_table_privilege('authenticated','private.order_items','INSERT'), 'authenticated cannot insert order items');
select ok(not has_sequence_privilege('anon','private.orders_id_seq','USAGE'), 'anon cannot use orders identity sequence');
select ok(not has_sequence_privilege('authenticated','private.order_items_id_seq','USAGE'), 'authenticated cannot use items identity sequence');
select ok(not has_function_privilege('public','private.is_valid_order_transition(text,text)','EXECUTE'), 'PUBLIC cannot execute lifecycle helper');
select ok(not has_function_privilege('anon','private.calculate_order_selection_price_cents(text,bigint,integer)','EXECUTE'), 'anon cannot execute pricing helper');
select ok(not has_function_privilege('authenticated','private.order_audit_json(private.orders)','EXECUTE'), 'authenticated cannot execute audit serializer');

delete from private.products where id = 910;
select ok((select product_id is null from private.order_items limit 1), 'product delete preserves order item snapshot');
delete from private.orders where idempotency_key = '10000000-0000-0000-0000-000000000001';
select is((select count(*) from private.order_items), 0::bigint, 'internal order delete cascades items');

select * from finish();
rollback;

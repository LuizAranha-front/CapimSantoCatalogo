begin;
select no_plan();

insert into private.categories(id, name, normalized_name, sort_order)
values ('order-rpc-test', 'Order RPC Test', 'order-rpc-test', 990000);

insert into private.products(
  id, sku, slug, name, category_id, status, is_available, is_featured,
  sale_type, price_mode, price_cents, currency
) values
  (910001, 'TEST-ORDER-BULK', 'test-order-bulk', 'Bulk Test', 'order-rpc-test', 'active', true, false, 'bulk', 'per_kg', 14000, 'BRL'),
  (910002, 'TEST-ORDER-UNIT', 'test-order-unit', 'Unit Test', 'order-rpc-test', 'active', true, false, 'unit', 'per_unit', 1234, 'BRL'),
  (910003, 'TEST-ORDER-DRAFT', 'test-order-draft', 'Draft Test', 'order-rpc-test', 'draft', true, false, 'unit', 'per_unit', 100, 'BRL'),
  (910004, 'TEST-ORDER-INACTIVE', 'test-order-inactive', 'Inactive Test', 'order-rpc-test', 'inactive', true, false, 'unit', 'per_unit', 100, 'BRL'),
  (910005, 'TEST-ORDER-ARCHIVED', 'test-order-archived', 'Archived Test', 'order-rpc-test', 'archived', true, false, 'unit', 'per_unit', 100, 'BRL'),
  (910006, 'TEST-ORDER-UNAVAILABLE', 'test-order-unavailable', 'Unavailable Test', 'order-rpc-test', 'active', false, false, 'unit', 'per_unit', 100, 'BRL'),
  (910007, 'TEST-ORDER-NOINV', 'test-order-noinv', 'No Inventory Test', 'order-rpc-test', 'active', true, false, 'unit', 'per_unit', 100, 'BRL'),
  (910008, 'TEST-ORDER-ZERO', 'test-order-zero', 'Zero Stock Test', 'order-rpc-test', 'active', true, false, 'unit', 'per_unit', 100, 'BRL'),
  (910009, 'TEST-ORDER-ROUND', 'test-order-round', 'Rounding Test', 'order-rpc-test', 'active', true, false, 'bulk', 'per_kg', 999, 'BRL');

insert into private.inventory(product_id, tracking_mode, available_quantity) values
  (910001, 'tracked', 2000),
  (910002, 'untracked', null),
  (910003, 'untracked', null),
  (910004, 'untracked', null),
  (910005, 'untracked', null),
  (910006, 'untracked', null),
  (910008, 'tracked', 0),
  (910009, 'untracked', null);

select function_returns('api', 'create_order', array['jsonb'], 'jsonb');
select volatility_is('api', 'create_order', array['jsonb'], 'volatile');
select is_definer('api', 'create_order', array['jsonb']);
select is(
  (select p.proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='api' and p.proname='create_order'),
  array['search_path=""'],
  'create_order has empty search_path'
);
select ok(not has_function_privilege('public', 'api.create_order(jsonb)', 'execute'), 'PUBLIC cannot execute create_order');
select ok(has_function_privilege('anon', 'api.create_order(jsonb)', 'execute'), 'anon can execute create_order');
select ok(has_function_privilege('authenticated', 'api.create_order(jsonb)', 'execute'), 'authenticated can execute create_order');
select ok(not has_table_privilege('anon', 'private.orders', 'select'), 'anon still cannot read orders');
select ok(not has_table_privilege('authenticated', 'private.order_items', 'insert'), 'authenticated still cannot insert order items');

create temporary table pickup_result as
select api.create_order($json${
  "idempotencyKey":"11000000-0000-0000-0000-000000000001",
  "customer":{"name":"  Cliente Teste  ","phone":" 85984198855 "},
  "fulfillment":{"type":"pickup"},
  "items":[
    {"productId":910001,"saleType":"bulk","weightGrams":50,"quantity":2},
    {"productId":910001,"saleType":"bulk","weightGrams":50,"quantity":1},
    {"productId":910002,"saleType":"unit","quantity":2}
  ],
  "notes":"   "
}$json$::jsonb) response;

select is((select response->>'status' from pickup_result), 'pending', 'pickup is pending');
select is((select response->>'totalCents' from pickup_result), '4568', 'server prices and sums pickup');
select is((select response#>>'{customer,name}' from pickup_result), 'Cliente Teste', 'customer name trimmed');
select is((select response#>>'{customer,phone}' from pickup_result), '85984198855', 'phone trimmed without commercial rewriting');
select is((select response->'notes' from pickup_result), 'null'::jsonb, 'whitespace notes normalize to null');
select is((select jsonb_array_length(response->'items') from pickup_result), 2, 'equivalent bulk selections consolidated');
select is((select response#>>'{items,0,quantity}' from pickup_result), '3', 'duplicate quantities summed');
select is((select response#>>'{items,0,selectionPriceCents}' from pickup_result), '700', 'bulk 50g server price');
select is((select response#>>'{items,1,selectionPriceCents}' from pickup_result), '1234', 'unit server price');
select is((select customer_name from private.orders where idempotency_key='11000000-0000-0000-0000-000000000001'), 'Cliente Teste', 'customer snapshot persisted');
select is((select delivery_street from private.orders where idempotency_key='11000000-0000-0000-0000-000000000001'), null, 'pickup has no address');
select is((select count(*) from private.order_items where order_id=(select id from private.orders where idempotency_key='11000000-0000-0000-0000-000000000001')), 2::bigint, 'two consolidated snapshots persisted');
select is((select inventory_tracking_mode from private.order_items where product_id=910001 limit 1), null, 'pending item tracking effect is null');
select is((select available_quantity from private.inventory where product_id=910001), 2000, 'tracked inventory quantity unchanged');
select is((select version from private.inventory where product_id=910001), 1::bigint, 'tracked inventory version unchanged');
select is((select count(*) from private.audit_log where action='order.create'), 1::bigint, 'one create audit');
select is((select actor_user_id from private.audit_log where action='order.create'), null, 'guest audit has no actor');
select is((select after_data->>'itemCount' from private.audit_log where action='order.create'), '2', 'audit contains approved item count');
select ok(not ((select after_data from private.audit_log where action='order.create')::text ~ 'Cliente Teste|85984198855'), 'audit excludes customer PII');
select ok(not ((select response from pickup_result) ?| array['id','requestHash','version','inventory','audit']), 'response excludes root internals');
select ok(not ((select response#>'{items,0}' from pickup_result) ?| array['productSku','inventoryQuantity','inventoryTrackingMode']), 'response items exclude internals');

create temporary table replay_result as
select api.create_order($json${
  "idempotencyKey":"11000000-0000-0000-0000-000000000001",
  "customer":{"name":"Cliente Teste","phone":"85984198855"},
  "fulfillment":{"type":"pickup"},
  "items":[
    {"productId":910001,"saleType":"bulk","weightGrams":50,"quantity":3},
    {"productId":910002,"saleType":"unit","quantity":2}
  ]
}$json$::jsonb) response;
select is((select response from replay_result), (select response from pickup_result), 'canonical replay response is structurally identical');
select is((select count(*) from private.orders), 1::bigint, 'replay creates no order');
select is((select count(*) from private.order_items), 2::bigint, 'replay creates no items');
select is((select count(*) from private.audit_log where action='order.create'), 1::bigint, 'replay creates no audit');
select throws_ok(
  $$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000001","customer":{"name":"Other","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":910002,"saleType":"unit","quantity":1}]}'::jsonb)$$,
  '22023', 'IDEMPOTENCY_KEY_REUSED', 'same key with different material is rejected'
);

create temporary table delivery_result as
select api.create_order($json${
  "idempotencyKey":"11000000-0000-0000-0000-000000000002",
  "customer":{"name":"Delivery Test","phone":"85984198856"},
  "fulfillment":{"type":"delivery","street":" Rua A ","number":" 10 ","neighborhood":" Centro ","complement":"  "},
  "items":[{"productId":910001,"saleType":"bulk","weightGrams":250,"quantity":1}],
  "notes":" Entregar teste "
}$json$::jsonb) response;
select is((select response#>>'{fulfillment,street}' from delivery_result), 'Rua A', 'delivery street normalized');
select is((select response#>>'{fulfillment,number}' from delivery_result), '10', 'delivery number normalized');
select is((select response#>>'{fulfillment,neighborhood}' from delivery_result), 'Centro', 'delivery neighborhood normalized');
select ok(not ((select response#>'{fulfillment}' from delivery_result) ? 'complement'), 'empty complement omitted publicly');
select is((select response->>'notes' from delivery_result), 'Entregar teste', 'notes normalized');
select is((select response->>'totalCents' from delivery_result), '3500', 'bulk 250g price');
select is((select available_quantity from private.inventory where product_id=910001), 2000, 'delivery also does not decrement inventory');

create temporary table pricing_result as
select api.create_order($json${
  "idempotencyKey":"11000000-0000-0000-0000-000000000003",
  "customer":{"name":"Pricing Test","phone":"85984198857"},
  "fulfillment":{"type":"pickup"},
  "items":[
    {"productId":910001,"saleType":"bulk","weightGrams":100,"quantity":1},
    {"productId":910001,"saleType":"bulk","weightGrams":500,"quantity":1},
    {"productId":910001,"saleType":"bulk","weightGrams":1000,"quantity":1},
    {"productId":910009,"saleType":"bulk","weightGrams":50,"quantity":1}
  ]
}$json$::jsonb) response;
select is((select response#>>'{items,0,selectionPriceCents}' from pricing_result), '1400', 'bulk 100g parity');
select is((select response#>>'{items,1,selectionPriceCents}' from pricing_result), '7000', 'bulk 500g parity');
select is((select response#>>'{items,2,selectionPriceCents}' from pricing_result), '14000', 'bulk 1000g parity');
select is((select response#>>'{items,3,selectionPriceCents}' from pricing_result), '50', 'fractional cent rounds server-side');
select is((select response->>'totalCents' from pricing_result), '22450', 'multiple server-priced lines sum exactly');

select throws_ok($$select api.create_order('{}'::jsonb)$$, '22023', 'INVALID_PAYLOAD', 'required root fields enforced');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000010","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[],"extra":1}'::jsonb)$$, '22023', 'UNKNOWN_FIELDS', 'root unknown key rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000011","customer":{"name":"A","phone":"85984198855","email":"x"},"fulfillment":{"type":"pickup"},"items":[{"productId":910002,"saleType":"unit","quantity":1}]}'::jsonb)$$, '22023', 'UNKNOWN_FIELDS', 'customer unknown key rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000012","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup","street":"x"},"items":[{"productId":910002,"saleType":"unit","quantity":1}]}'::jsonb)$$, '22023', 'UNKNOWN_FIELDS', 'pickup address rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000013","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":910002,"saleType":"unit","quantity":1,"price":1}]}'::jsonb)$$, '22023', 'UNKNOWN_FIELDS', 'item price rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"bad","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":910002,"saleType":"unit","quantity":1}]}'::jsonb)$$, '22023', 'INVALID_PAYLOAD', 'invalid UUID rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000014","customer":{"name":" ","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":910002,"saleType":"unit","quantity":1}]}'::jsonb)$$, '22023', 'INVALID_CUSTOMER', 'empty name rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000015","customer":{"name":"A","phone":"123"},"fulfillment":{"type":"pickup"},"items":[{"productId":910002,"saleType":"unit","quantity":1}]}'::jsonb)$$, '22023', 'INVALID_CUSTOMER', 'short phone rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000016","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"delivery","street":"A","number":"1"},"items":[{"productId":910002,"saleType":"unit","quantity":1}]}'::jsonb)$$, '22023', 'INVALID_FULFILLMENT', 'incomplete delivery rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000017","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":999999,"saleType":"unit","quantity":1}]}'::jsonb)$$, 'P0001', 'PRODUCT_NOT_FOUND', 'missing product rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000018","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":910003,"saleType":"unit","quantity":1}]}'::jsonb)$$, 'P0001', 'PRODUCT_NOT_PUBLIC', 'draft product rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000019","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":910004,"saleType":"unit","quantity":1}]}'::jsonb)$$, 'P0001', 'PRODUCT_NOT_PUBLIC', 'inactive product rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000020","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":910005,"saleType":"unit","quantity":1}]}'::jsonb)$$, 'P0001', 'PRODUCT_NOT_PUBLIC', 'archived product rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000021","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":910006,"saleType":"unit","quantity":1}]}'::jsonb)$$, 'P0001', 'PRODUCT_UNAVAILABLE', 'unavailable product rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000022","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":910002,"saleType":"bulk","weightGrams":50,"quantity":1}]}'::jsonb)$$, 'P0001', 'SALE_TYPE_MISMATCH', 'sale type mismatch rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000023","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":910007,"saleType":"unit","quantity":1}]}'::jsonb)$$, 'P0001', 'INVALID_INVENTORY', 'missing inventory rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000024","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":910008,"saleType":"unit","quantity":1}]}'::jsonb)$$, 'P0001', 'INSUFFICIENT_STOCK', 'tracked zero rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000025","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":910001,"saleType":"bulk","weightGrams":2050,"quantity":1}]}'::jsonb)$$, 'P0001', 'INSUFFICIENT_STOCK', 'tracked insufficient demand rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000026","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":910002,"saleType":"unit","quantity":0}]}'::jsonb)$$, '22023', 'ORDER_LIMIT_EXCEEDED', 'zero quantity rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000027","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":910002,"saleType":"unit","quantity":1.5}]}'::jsonb)$$, '22023', 'INVALID_ITEM', 'fractional quantity rejected');
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000028","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":910001,"saleType":"bulk","weightGrams":75,"quantity":1}]}'::jsonb)$$, '22023', 'INVALID_ITEM', 'invalid bulk step rejected');
select throws_ok(
  $$select api.create_order(jsonb_build_object(
    'idempotencyKey','11000000-0000-0000-0000-000000000029',
    'customer',jsonb_build_object('name','A','phone','85984198855'),
    'fulfillment',jsonb_build_object('type','pickup'),
    'items',(select jsonb_agg(jsonb_build_object('productId',910002,'saleType','unit','quantity',1)) from generate_series(1,51))
  ))$$,
  '22023', 'ORDER_LIMIT_EXCEEDED', 'more than 50 input items rejected'
);
select throws_ok(
  $$select api.create_order(jsonb_build_object(
    'idempotencyKey','11000000-0000-0000-0000-000000000030',
    'customer',jsonb_build_object('name',repeat('N',121),'phone','85984198855'),
    'fulfillment',jsonb_build_object('type','pickup'),
    'items',jsonb_build_array(jsonb_build_object('productId',910002,'saleType','unit','quantity',1))
  ))$$,
  '22023', 'INVALID_CUSTOMER', 'long customer name rejected'
);
select throws_ok(
  $$select api.create_order(jsonb_build_object(
    'idempotencyKey','11000000-0000-0000-0000-000000000031',
    'customer',jsonb_build_object('name','A','phone',repeat('9',33)),
    'fulfillment',jsonb_build_object('type','pickup'),
    'items',jsonb_build_array(jsonb_build_object('productId',910002,'saleType','unit','quantity',1))
  ))$$,
  '22023', 'INVALID_CUSTOMER', 'long phone rejected'
);
select throws_ok(
  $$select api.create_order(jsonb_build_object(
    'idempotencyKey','11000000-0000-0000-0000-000000000032',
    'customer',jsonb_build_object('name','A','phone','85984198855'),
    'fulfillment',jsonb_build_object('type','pickup'),
    'items',jsonb_build_array(jsonb_build_object('productId',910002,'saleType','unit','quantity',1)),
    'notes',repeat('X',501)
  ))$$,
  '22023', 'INVALID_PAYLOAD', 'long notes rejected'
);
select throws_ok(
  $$select api.create_order(jsonb_build_object(
    'idempotencyKey','11000000-0000-0000-0000-000000000033',
    'customer',jsonb_build_object('name','A','phone','85984198855'),
    'fulfillment',jsonb_build_object('type','delivery','street',repeat('S',161),'number','1','neighborhood','N'),
    'items',jsonb_build_array(jsonb_build_object('productId',910002,'saleType','unit','quantity',1))
  ))$$,
  '22023', 'INVALID_FULFILLMENT', 'long address rejected'
);
select throws_ok($$select api.create_order('{"idempotencyKey":"11000000-0000-0000-0000-000000000034","customer":{"name":"A","phone":"85984198855"},"fulfillment":{"type":"pickup"},"items":[{"productId":910001,"saleType":"bulk","weightGrams":2147483600,"quantity":2}]}'::jsonb)$$, '22023', 'ORDER_LIMIT_EXCEEDED', 'inventory demand overflow rejected');

select is((select count(*) from private.orders), 3::bigint, 'failed calls are atomic and create no orders');
select is((select count(*) from private.audit_log where action='order.create'), 3::bigint, 'failed calls create no audits');
select is((select available_quantity from private.inventory where product_id=910001), 2000, 'all validations preserve stock');
select is((select version from private.inventory where product_id=910001), 1::bigint, 'all validations preserve inventory version');

select * from finish();
rollback;

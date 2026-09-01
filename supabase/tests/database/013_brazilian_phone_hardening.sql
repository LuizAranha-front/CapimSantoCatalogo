begin;
select no_plan();

select function_returns('private', 'normalize_brazilian_phone', array['text'], 'text');
select volatility_is('private', 'normalize_brazilian_phone', array['text'], 'immutable');
select isnt_definer('private', 'normalize_brazilian_phone', array['text']);
select ok(not has_function_privilege('public', 'private.normalize_brazilian_phone(text)', 'execute'), 'phone helper is private');
select ok(not has_function_privilege('anon', 'private.create_order_canonical(jsonb)', 'execute'), 'canonical implementation is not an endpoint');
select ok(has_function_privilege('anon', 'api.create_order(jsonb)', 'execute'), 'public wrapper remains available to guests');

select is(private.normalize_brazilian_phone('88998419885'), '88998419885', 'plain mobile accepted');
select is(private.normalize_brazilian_phone('(88) 99841-9885'), '88998419885', 'formatted mobile accepted');
select is(private.normalize_brazilian_phone('88 99841-9885'), '88998419885', 'spaced mobile accepted');
select is(private.normalize_brazilian_phone('+55 (88) 99841-9885'), '88998419885', 'explicit +55 normalized');
select is(private.normalize_brazilian_phone('8832321234'), '8832321234', 'plain landline accepted');
select is(private.normalize_brazilian_phone('(88) 3232-1234'), '8832321234', 'formatted landline accepted');

select throws_ok($$select private.normalize_brazilian_phone('9898419885')$$, '22023', 'INVALID_CUSTOMER', 'smoke invalid phone rejected');
select throws_ok($$select private.normalize_brazilian_phone('8898419885')$$, '22023', 'INVALID_CUSTOMER', 'ten digit subscriber starting nine rejected');
select throws_ok($$select private.normalize_brazilian_phone('8812345678')$$, '22023', 'INVALID_CUSTOMER', 'landline subscriber starting one rejected');
select throws_ok($$select private.normalize_brazilian_phone('88098419885')$$, '22023', 'INVALID_CUSTOMER', 'mobile subscriber not starting nine rejected');
select throws_ok($$select private.normalize_brazilian_phone('123')$$, '22023', 'INVALID_CUSTOMER', 'short phone rejected');
select throws_ok($$select private.normalize_brazilian_phone('texto')$$, '22023', 'INVALID_CUSTOMER', 'text rejected');
select throws_ok($$select private.normalize_brazilian_phone('abc88998419885')$$, '22023', 'INVALID_CUSTOMER', 'arbitrary prefix rejected');
select throws_ok($$select private.normalize_brazilian_phone('88998419885xyz')$$, '22023', 'INVALID_CUSTOMER', 'arbitrary suffix rejected');
select throws_ok($$select private.normalize_brazilian_phone('08998419885')$$, '22023', 'INVALID_CUSTOMER', 'DDD starting zero rejected');
select throws_ok($$select private.normalize_brazilian_phone('+54 88 99841-9885')$$, '22023', 'INVALID_CUSTOMER', 'different country prefix rejected');

insert into private.categories(id, name, normalized_name, sort_order)
values ('phone-hardening-test', 'Phone Hardening Test', 'phone-hardening-test', 992000);

insert into private.products(
  id, sku, slug, name, category_id, status, is_available, is_featured,
  sale_type, price_mode, price_cents, currency
) values (
  920001, 'TEST-PHONE-UNIT', 'test-phone-unit', 'Phone Unit',
  'phone-hardening-test', 'active', true, false,
  'unit', 'per_unit', 1234, 'BRL'
);

insert into private.inventory(product_id, tracking_mode, available_quantity)
values (920001, 'untracked', null);

create temporary table formatted_phone_order as
select api.create_order($json${
  "idempotencyKey":"12000000-0000-0000-0000-000000000001",
  "customer":{"name":"Phone Test","phone":"(88) 99841-9885"},
  "fulfillment":{"type":"pickup"},
  "items":[{"productId":920001,"saleType":"unit","quantity":1}]
}$json$::jsonb) response;

create temporary table canonical_phone_replay as
select api.create_order($json${
  "idempotencyKey":"12000000-0000-0000-0000-000000000001",
  "customer":{"name":"Phone Test","phone":"88998419885"},
  "fulfillment":{"type":"pickup"},
  "items":[{"productId":920001,"saleType":"unit","quantity":1}]
}$json$::jsonb) response;

select is(
  (select response from canonical_phone_replay),
  (select response from formatted_phone_order),
  'visual formatting replays the same canonical request'
);
select is(
  (select customer_phone from private.orders where idempotency_key = '12000000-0000-0000-0000-000000000001'),
  '88998419885',
  'customer phone persists as national digits'
);
select is(
  (select count(*) from private.orders where idempotency_key = '12000000-0000-0000-0000-000000000001'),
  1::bigint,
  'canonical replay creates exactly one order'
);
select is(
  (select count(*) from private.audit_log where action = 'order.create' and entity_id = (
    select id::text from private.orders where idempotency_key = '12000000-0000-0000-0000-000000000001'
  )),
  1::bigint,
  'canonical replay creates exactly one audit event'
);
select is((select available_quantity from private.inventory where product_id = 920001), null, 'order create preserves inventory quantity');
select is((select version from private.inventory where product_id = 920001), 1::bigint, 'order create preserves inventory version');

select throws_ok(
  $$select api.create_order('{"idempotencyKey":"12000000-0000-0000-0000-000000000002","customer":{"name":"A","phone":"9898419885"},"fulfillment":{"type":"pickup"},"items":[{"productId":920001,"saleType":"unit","quantity":1}]}'::jsonb)$$,
  '22023', 'INVALID_CUSTOMER', 'direct RPC rejects the smoke invalid phone'
);

select * from finish();
rollback;

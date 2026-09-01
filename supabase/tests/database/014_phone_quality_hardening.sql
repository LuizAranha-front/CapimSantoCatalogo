begin;
select no_plan();

select is(private.normalize_brazilian_phone('88984198855'), '88984198855', 'real DDD with normal mobile accepted');
select is(private.normalize_brazilian_phone('(88) 98419-8855'), '88984198855', 'formatted normal mobile accepted');
select is(private.normalize_brazilian_phone('8832321234'), '8832321234', 'normal landline remains accepted');

select throws_ok($$select private.normalize_brazilian_phone('20984198855')$$, '22023', 'INVALID_CUSTOMER', 'plausible but nonexistent DDD rejected');
select throws_ok($$select private.normalize_brazilian_phone('98999999999')$$, '22023', 'INVALID_CUSTOMER', 'repeated mobile subscriber rejected');
select throws_ok($$select private.normalize_brazilian_phone('88888888888')$$, '22023', 'INVALID_CUSTOMER', 'another repeated mobile subscriber rejected');
select throws_ok($$select private.normalize_brazilian_phone('8833333333')$$, '22023', 'INVALID_CUSTOMER', 'repeated landline subscriber rejected');
select throws_ok($$select private.normalize_brazilian_phone('9898419885')$$, '22023', 'INVALID_CUSTOMER', 'F1 invalid structure remains rejected');

select throws_ok(
  $$select api.create_order('{"idempotencyKey":"14000000-0000-0000-0000-000000000001","customer":{"name":"A","phone":"98999999999"},"fulfillment":{"type":"pickup"},"items":[{"productId":1,"saleType":"bulk","weightGrams":50,"quantity":1}]}'::jsonb)$$,
  '22023', 'INVALID_CUSTOMER', 'public RPC rejects repeated placeholder before creating an order'
);

select is(
  (select count(*) from private.orders where idempotency_key = '14000000-0000-0000-0000-000000000001'),
  0::bigint,
  'rejected placeholder creates no order'
);

select * from finish();
rollback;

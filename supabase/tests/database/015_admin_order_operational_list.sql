begin;
select no_plan();

select has_function(
  'api',
  'admin_list_orders',
  array['text','integer','integer','text','date','date']
);
select hasnt_function(
  'api',
  'admin_list_orders',
  array['text','integer','integer'],
  'legacy overload was removed'
);
select volatility_is(
  'api',
  'admin_list_orders',
  array['text','integer','integer','text','date','date'],
  'stable'
);
select ok(
  (select prosecdef
   from pg_proc
   where oid = 'api.admin_list_orders(text,integer,integer,text,date,date)'::regprocedure),
  'operational list is security definer'
);
select ok(
  (select proconfig @> array['search_path=""']
   from pg_proc
   where oid = 'api.admin_list_orders(text,integer,integer,text,date,date)'::regprocedure),
  'operational list has empty search_path'
);
select ok(
  not has_function_privilege(
    'public',
    'api.admin_list_orders(text,integer,integer,text,date,date)',
    'execute'
  ),
  'PUBLIC cannot execute operational list'
);
select ok(
  not has_function_privilege(
    'anon',
    'api.admin_list_orders(text,integer,integer,text,date,date)',
    'execute'
  ),
  'anon cannot execute operational list'
);
select ok(
  has_function_privilege(
    'authenticated',
    'api.admin_list_orders(text,integer,integer,text,date,date)',
    'execute'
  ),
  'authenticated can invoke operational list boundary'
);

insert into auth.users(id,email)
values
  ('81500000-0000-0000-0000-000000000001','operational-admin@test.local'),
  ('81500000-0000-0000-0000-000000000002','operational-user@test.local');

insert into private.admin_users(user_id,role,is_active)
values ('81500000-0000-0000-0000-000000000001','admin',true);

insert into private.orders(
  public_code,
  idempotency_key,
  request_hash,
  status,
  customer_name,
  customer_phone,
  fulfillment_type,
  total_cents,
  version,
  created_at,
  updated_at
)
values
  ('15000000-0000-0000-0000-000000000001','15000000-0000-0000-0000-000000000101','op-pre','pending','Before Local Day','85900000001','pickup',100,1,'2026-09-01 02:59:59+00','2026-09-01 02:59:59+00'),
  ('15000000-0000-0000-0000-000000000002','15000000-0000-0000-0000-000000000102','op-start','pending','Pending Start','85900000002','pickup',200,1,'2026-09-01 03:00:00+00','2026-09-01 03:00:00+00'),
  ('15000000-0000-0000-0000-000000000003','15000000-0000-0000-0000-000000000103','op-pending-tie-low','pending','Pending Tie Low','85900000003','pickup',300,1,'2026-09-01 12:00:00+00','2026-09-01 12:00:00+00'),
  ('15000000-0000-0000-0000-000000000004','15000000-0000-0000-0000-000000000104','op-pending-tie-high','pending','Pending Tie High','85900000004','pickup',400,1,'2026-09-01 12:00:00+00','2026-09-01 12:00:00+00'),
  ('15000000-0000-0000-0000-000000000005','15000000-0000-0000-0000-000000000105','op-confirmed','confirmed','Confirmed Newer','85900000005','pickup',500,1,'2026-09-01 20:00:00+00','2026-09-01 20:00:00+00'),
  ('15000000-0000-0000-0000-000000000006','15000000-0000-0000-0000-000000000106','op-end','pending','Pending End','85900000006','pickup',600,1,'2026-09-02 02:59:59+00','2026-09-02 02:59:59+00'),
  ('15000000-0000-0000-0000-000000000007','15000000-0000-0000-0000-000000000107','op-post','confirmed','After Local Day','85900000007','pickup',700,1,'2026-09-02 03:00:00+00','2026-09-02 03:00:00+00'),
  ('15000000-0000-0000-0000-000000000008','15000000-0000-0000-0000-000000000108','op-completed','completed','Completed Older','85900000008','pickup',800,1,'2026-09-01 10:00:00+00','2026-09-01 10:00:00+00'),
  ('15000000-0000-0000-0000-000000000009','15000000-0000-0000-0000-000000000109','op-cancelled','cancelled','Cancelled Newer','85900000009','pickup',900,1,'2026-09-01 11:00:00+00','2026-09-01 11:00:00+00');

set local role anon;
select throws_ok(
  $$select api.admin_list_orders(null,50,0,'active',null,null)$$,
  '42501',
  null,
  'anon denied operational list'
);
reset role;

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"81500000-0000-0000-0000-000000000002","role":"authenticated"}',
  true
);
select throws_ok(
  $$select api.admin_list_orders(null,50,0,'active',null,null)$$,
  '42501',
  'ACTIVE_ADMIN_REQUIRED',
  'authenticated non-admin denied'
);
select set_config(
  'request.jwt.claims',
  '{"sub":"81500000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);

select set_config(
  'test.op_active',
  api.admin_list_orders(null,100,0,'active',null,null)::text,
  true
);
select is(
  (current_setting('test.op_active')::jsonb->>'totalCount')::bigint,
  7::bigint,
  'active contains all pending and confirmed fixtures'
);
select is(
  (select jsonb_agg(value->>'status')::text
   from jsonb_array_elements(current_setting('test.op_active')::jsonb->'orders')),
  '["pending", "pending", "pending", "pending", "pending", "confirmed", "confirmed"]',
  'active contains only pending followed by confirmed'
);
select is(
  current_setting('test.op_active')::jsonb#>>'{orders,0,customerName}',
  'Pending End',
  'newest pending precedes newer confirmed'
);
select is(
  current_setting('test.op_active')::jsonb#>>'{orders,1,customerName}',
  'Pending Tie High',
  'pending id descending breaks timestamp tie'
);
select is(
  current_setting('test.op_active')::jsonb#>>'{orders,2,customerName}',
  'Pending Tie Low',
  'pending timestamp tie keeps lower id second'
);

select set_config(
  'test.op_history',
  api.admin_list_orders(null,100,0,'history',null,null)::text,
  true
);
select is(
  (select jsonb_agg(value->>'status')::text
   from jsonb_array_elements(current_setting('test.op_history')::jsonb->'orders')),
  '["cancelled", "completed"]',
  'history contains terminal statuses in chronological order'
);
select is(current_setting('test.op_history')::jsonb->'counts','null'::jsonb,'history counts are null');

select set_config('test.op_all',api.admin_list_orders(null,100,0)::text,true);
select is(
  (current_setting('test.op_all')::jsonb->>'totalCount')::bigint,
  9::bigint,
  'legacy call still lists all statuses'
);
select is(current_setting('test.op_all')::jsonb->'counts','null'::jsonb,'legacy all counts are null');

set local time zone 'UTC';
select set_config(
  'test.op_same_day',
  api.admin_list_orders(null,2,0,'active','2026-09-01','2026-09-01')::text,
  true
);
select is(
  (current_setting('test.op_same_day')::jsonb->>'totalCount')::bigint,
  5::bigint,
  'same Fortaleza civil day includes exact local boundaries'
);
select is(
  jsonb_array_length(current_setting('test.op_same_day')::jsonb->'orders'),
  2,
  'same-day result is paginated after filtering'
);
select is(
  current_setting('test.op_same_day')::jsonb#>>'{counts,pending}',
  '4',
  'pending count is global despite page size'
);
select is(
  current_setting('test.op_same_day')::jsonb#>>'{counts,confirmed}',
  '1',
  'confirmed count is global despite page size'
);
select set_config(
  'test.op_status_count',
  api.admin_list_orders('pending',100,0,'active','2026-09-01','2026-09-01')::text,
  true
);
select is(
  (current_setting('test.op_status_count')::jsonb->>'totalCount')::bigint,
  4::bigint,
  'status filter narrows totalCount'
);
select is(
  current_setting('test.op_status_count')::jsonb#>>'{counts,confirmed}',
  '1',
  'active counts ignore status filter but respect dates'
);
select is(
  (api.admin_list_orders(null,100,0,'active','2026-09-02',null)->>'totalCount')::bigint,
  1::bigint,
  'date_from includes start of selected Fortaleza day'
);
select is(
  (api.admin_list_orders(null,100,0,'active',null,'2026-08-31')->>'totalCount')::bigint,
  1::bigint,
  'date_to uses exclusive start of following Fortaleza day'
);
select is(
  (api.admin_list_orders(null,100,0,'history','2026-09-01','2026-09-02')->>'totalCount')::bigint,
  2::bigint,
  'multi-day history range works'
);
select is(
  jsonb_array_length(api.admin_list_orders(null,2,99,'active',null,null)->'orders'),
  0,
  'offset beyond result returns empty page'
);
select is(
  (api.admin_list_orders(null,2,99,'active',null,null)->>'totalCount')::bigint,
  7::bigint,
  'offset beyond result preserves totalCount'
);

select lives_ok($$select api.admin_list_orders('pending',50,0,'active',null,null)$$,'active pending accepted');
select lives_ok($$select api.admin_list_orders('confirmed',50,0,'active',null,null)$$,'active confirmed accepted');
select lives_ok($$select api.admin_list_orders('cancelled',50,0,'history',null,null)$$,'history cancelled accepted');
select lives_ok($$select api.admin_list_orders('completed',50,0,'history',null,null)$$,'history completed accepted');
select lives_ok($$select api.admin_list_orders('pending',50,0,'all',null,null)$$,'all accepts pending');
select lives_ok($$select api.admin_list_orders('confirmed',50,0,'all',null,null)$$,'all accepts confirmed');
select lives_ok($$select api.admin_list_orders('cancelled',50,0,'all',null,null)$$,'all accepts cancelled');
select lives_ok($$select api.admin_list_orders('completed',50,0,'all',null,null)$$,'all accepts completed');
select throws_ok($$select api.admin_list_orders(null,50,0,'other',null,null)$$,'22023','INVALID_ORDER_VIEW','invalid view rejected');
select throws_ok($$select api.admin_list_orders('other',50,0,'all',null,null)$$,'22023','INVALID_ORDER_STATUS_FILTER','invalid status rejected');
select throws_ok($$select api.admin_list_orders('cancelled',50,0,'active',null,null)$$,'22023','INVALID_ORDER_FILTER','active rejects terminal status');
select throws_ok($$select api.admin_list_orders('pending',50,0,'history',null,null)$$,'22023','INVALID_ORDER_FILTER','history rejects active status');
select throws_ok($$select api.admin_list_orders(null,50,0,'active','2026-09-02','2026-09-01')$$,'22023','INVALID_DATE_RANGE','inverted date range rejected');
select throws_ok($$select api.admin_list_orders(null,0,0,'active',null,null)$$,'22023','INVALID_ORDER_PAGINATION','zero limit rejected');
select throws_ok($$select api.admin_list_orders(null,101,0,'active',null,null)$$,'22023','INVALID_ORDER_PAGINATION','limit above maximum rejected');
select throws_ok($$select api.admin_list_orders(null,50,-1,'active',null,null)$$,'22023','INVALID_ORDER_PAGINATION','negative offset rejected');

select ok(
  not ((current_setting('test.op_active')::jsonb#>'{orders,0}') ?| array[
    'customerPhone','phone','street','number','neighborhood','complement','notes',
    'idempotencyKey','requestHash'
  ]),
  'operational list does not expose PII or request internals'
);
reset role;

select ok(not has_table_privilege('authenticated','private.orders','select'),'orders remain private');
select is(
  (select count(*) from private.audit_log where action like 'order.lifecycle.%'),
  0::bigint,
  'read-only list tests create no lifecycle audit'
);

select * from finish();
rollback;

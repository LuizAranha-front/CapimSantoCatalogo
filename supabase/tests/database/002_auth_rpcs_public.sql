begin;
select plan(35);

insert into auth.users(id,email) values
 ('10000000-0000-0000-0000-000000000001','admin@test.local'),
 ('10000000-0000-0000-0000-000000000002','inactive@test.local'),
 ('10000000-0000-0000-0000-000000000003','user@test.local');
insert into private.admin_users(user_id,role,is_active) values
 ('10000000-0000-0000-0000-000000000001','admin',true),
 ('10000000-0000-0000-0000-000000000002','admin',false);

set local role anon;
select set_config('request.jwt.claims','{"role":"anon","aal":"aal1"}',true);
select throws_ok($$select api.admin_create_category('No auth')$$, '42501', null, 'anon cannot execute admin RPC');
select throws_ok($$select * from private.products$$, '42501', null, 'anon cannot select base Product');
select throws_ok($$insert into private.categories(id,name,normalized_name,sort_order) values('x','X','x',0)$$, '42501', null, 'T anon cannot write');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated","aal":"aal2"}',true);
select throws_ok($$select api.admin_create_category('No subject')$$, '42501', 'AUTH_REQUIRED', 'RPC without auth subject cannot write');
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2"}',true);
select throws_ok($$select api.admin_create_category('Non admin')$$, '42501', 'ACTIVE_ADMIN_REQUIRED', 'U non-admin cannot use write RPC');
select throws_ok($$insert into private.categories(id,name,normalized_name,sort_order) values('y','Y','y',0)$$, '42501', null, 'authenticated cannot direct write');

select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select api.admin_create_category('AAL1')$$, '42501', 'AAL2_REQUIRED', 'admin AAL1 cannot write');
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}',true);
select throws_ok($$select api.admin_create_category('Inactive')$$, '42501', 'ACTIVE_ADMIN_REQUIRED', 'inactive admin cannot write');

select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select lives_ok($$select api.admin_create_category('Óleos e Azeites')$$, 'V admin AAL2 creates category through RPC');
select is((select count(*) from api.list_public_categories()), 1::bigint, 'public category projection works');

select lives_ok($$select api.admin_create_product('{"slug":"produto-um","name":"Produto Um","categoryId":"oleos-e-azeites","isAvailable":true,"isFeatured":false,"saleType":"bulk","priceCents":100,"properties":["A","B"],"cautions":[],"ingredients":null}'::jsonb)$$, 'create Product succeeds');
reset role;
select is((select count(*) from private.products),1::bigint,'Product created once');
select is((select count(*) from private.inventory),1::bigint,'L create Product creates exactly one Inventory');
select is((select tracking_mode from private.inventory),'untracked','initial inventory untracked');
select is((select sku from private.products),'CS-' || lpad((select id::text from private.products),5,'0'),'generated SKU uses padded ID');
select is((select status from private.products),'draft','new Product starts draft');
select is((select count(*) from private.audit_log where action='product.create'),1::bigint,'create audit recorded');
select set_config('test.product_id',(select id::text from private.products where slug='produto-um'),true);

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select throws_ok($$select api.admin_update_product(current_setting('test.product_id')::integer,1,'{"id":99}'::jsonb)$$,'22023','UNKNOWN_FIELDS','W mass assignment id rejected');
select throws_ok($$select api.admin_update_product(current_setting('test.product_id')::integer,1,'{"sku":"X"}'::jsonb)$$,'22023','UNKNOWN_FIELDS','mass assignment sku rejected');
select throws_ok($$select api.admin_update_product(current_setting('test.product_id')::integer,1,'{"status":"active"}'::jsonb)$$,'22023','UNKNOWN_FIELDS','mass assignment status rejected');
select throws_ok($$select api.admin_update_product(current_setting('test.product_id')::integer,1,'{"version":99}'::jsonb)$$,'22023','UNKNOWN_FIELDS','mass assignment version rejected');
select throws_ok($$select api.admin_update_product(current_setting('test.product_id')::integer,1,'{"inventado":true}'::jsonb)$$,'22023','UNKNOWN_FIELDS','invented field rejected');
select throws_ok($$select api.admin_update_product(current_setting('test.product_id')::integer,1,'{"isAvailable":"yes"}'::jsonb)$$,'22023','INVALID_FIELD_TYPE','incompatible patch type rejected');
select lives_ok($$select api.admin_update_product(current_setting('test.product_id')::integer,1,'{"name":"Produto Atualizado"}'::jsonb)$$,'valid patch accepted');
select throws_ok($$select api.admin_update_product(current_setting('test.product_id')::integer,1,'{"name":"Stale"}'::jsonb)$$,'40001','STALE_PRODUCT_VERSION','P stale Product version rejected');
select throws_ok($$select api.admin_change_product_lifecycle(current_setting('test.product_id')::integer,2,'reactivate')$$,'22023','INVALID_LIFECYCLE_TRANSITION','X invalid lifecycle rejected');
select lives_ok($$select api.admin_change_product_lifecycle(current_setting('test.product_id')::integer,2,'publish')$$,'publish succeeds');
select throws_ok($$select api.admin_update_product(current_setting('test.product_id')::integer,3,'{"slug":"changed"}'::jsonb)$$,'22023','SLUG_IMMUTABLE_AFTER_DRAFT','slug immutable after draft');
select lives_ok($$select api.admin_update_inventory(current_setting('test.product_id')::integer,1,'tracked',0)$$,'inventory update tracked zero');
select throws_ok($$select api.admin_update_inventory(current_setting('test.product_id')::integer,1,'tracked',1)$$,'40001','STALE_INVENTORY_VERSION','stale Inventory version rejected');
reset role;

set local role anon;
select set_config('request.jwt.claims','{"role":"anon","aal":"aal1"}',true);
select is((select count(*) from api.list_public_products()),1::bigint,'Q anon sees active only');
select ok(not ((select api.list_public_products()) ? 'sku'),'R public Product omits SKU');
select ok(not ((select api.list_public_products()) ? 'availableQuantity'),'S public Product omits exact Inventory');
select is((select api.list_public_products()->>'availabilityStatus'),'unavailable','availability reflects tracked zero');
select throws_ok($$delete from private.products where slug='produto-um'$$,'42501',null,'Z common DELETE denied');
reset role;

select * from finish();
rollback;

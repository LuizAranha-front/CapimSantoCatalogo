begin;
select plan(27);

insert into auth.users(id,email) values ('20000000-0000-0000-0000-000000000001','admin2@test.local');
insert into private.admin_users(user_id,role,is_active) values ('20000000-0000-0000-0000-000000000001','admin',true);
insert into private.categories(id,name,normalized_name,sort_order) values
 ('legacy-category','Legacy Category','legacy-category',20),
 ('first-category','First Category','first-category',10);
insert into private.products(id,sku,slug,name,category_id,status,is_available,is_featured,sale_type,price_mode,price_cents,currency,properties,cautions,ingredients,sort_order)
values
 (700,'OLD-sku','legacy-slug','Legacy Product','legacy-category','active',true,false,'unit','per_unit',12345,'BRL',array['first','second'],array[]::text[],array['one','two'],30),
 (500,'BULK-OLD','bulk-legacy','Bulk Legacy','first-category','active',true,true,'bulk','per_kg',999,'BRL',array[]::text[],null,null,10);
insert into private.inventory(product_id,tracking_mode,available_quantity) values
 (700,'tracked',7),(500,'untracked',null);

select is((select id from private.products where id=700),700,'AA explicit ID preserved');
select is((select sku from private.products where id=700),'OLD-sku','AB legacy SKU preserved');
select is((select slug from private.products where id=700),'legacy-slug','AC slug preserved');
select is((select category_id from private.products where id=700),'legacy-category','AD textual Category ID preserved');
select results_eq($$select id from private.categories order by sort_order,id$$,$$values ('first-category'::text),('legacy-category'::text)$$,'AE Category order preserved');
select results_eq($$select id from private.products order by sort_order nulls last,name,id$$,$$values (500),(700)$$,'AE Product order preserved');
select is((select price_cents from private.products where id=700),12345,'AF price cents exact');
select is((select properties from private.products where id=700),array['first','second'],'AG array order preserved');
select is((select ingredients from private.products where id=700),array['one','two'],'AG ingredients order preserved');
select is((select tracking_mode from private.inventory where product_id=700),'tracked','AH tracked preserved');
select is((select tracking_mode from private.inventory where product_id=500),'untracked','AH untracked preserved');
select is(case (select sale_type from private.products where id=500) when 'bulk' then 'gram' else 'unit' end,'gram','AI bulk stockUnit derived');
select is(case (select sale_type from private.products where id=700) when 'bulk' then 'gram' else 'unit' end,'unit','AI unit stockUnit derived');

select setval('private.products_id_seq',(select max(id) from private.products),true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"20000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select lives_ok($$select api.admin_create_product('{"slug":"after-import","name":"After Import","categoryId":"first-category","isAvailable":true,"isFeatured":false,"saleType":"unit","priceCents":1,"properties":[]}'::jsonb)$$,'create after import');
reset role;
select is((select id from private.products where slug='after-import'),701,'AJ new ID is MAX+1');
select is((select sku from private.products where slug='after-import'),'CS-00701','AJ generated SKU follows new ID');
select ok((select list_public_products->'pricePolicy' from api.list_public_products() limit 1) is not null,'AK price policy reconstructible');
select ok((select list_public_products->'category' from api.list_public_products() limit 1) is not null,'AK Category reconstructible');

select ok(not has_table_privilege('anon','private.products','SELECT'),'anon has no Product SELECT');
select ok(not has_table_privilege('authenticated','private.products','INSERT'),'authenticated has no Product INSERT');
select ok(not has_table_privilege('authenticated','private.products','DELETE'),'authenticated has no Product DELETE');
select ok(has_function_privilege('anon','api.list_public_products()','EXECUTE'),'anon explicitly executes public projection');
select ok(not has_function_privilege('anon','api.admin_create_product(jsonb)','EXECUTE'),'anon cannot execute admin create');

create or replace function private.fail_product_audit_for_test()
returns trigger language plpgsql set search_path='' as $$begin
  if new.action='product.create' then raise exception 'TEST_AUDIT_FAILURE'; end if;
  return new;
end$$;
create trigger fail_product_audit_for_test before insert on private.audit_log
for each row execute function private.fail_product_audit_for_test();
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"20000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select throws_ok($$select api.admin_create_product('{"slug":"must-rollback","name":"Must Rollback","categoryId":"first-category","isAvailable":true,"isFeatured":false,"saleType":"unit","priceCents":1,"properties":[]}'::jsonb)$$,'P0001','TEST_AUDIT_FAILURE','M/Y audit failure aborts mutation');
reset role;
select is((select count(*) from private.products where slug='must-rollback'),0::bigint,'M/Y Product rolled back with audit failure');

drop trigger fail_product_audit_for_test on private.audit_log;
create or replace function private.fail_inventory_for_test()
returns trigger language plpgsql set search_path='' as $$begin
  raise exception 'TEST_INVENTORY_FAILURE';
end$$;
create trigger fail_inventory_for_test before insert on private.inventory
for each row execute function private.fail_inventory_for_test();
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"20000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select throws_ok($$select api.admin_create_product('{"slug":"inventory-must-rollback","name":"Inventory Must Rollback","categoryId":"first-category","isAvailable":true,"isFeatured":false,"saleType":"unit","priceCents":1,"properties":[]}'::jsonb)$$,'P0001','TEST_INVENTORY_FAILURE','M Inventory failure aborts create transaction');
reset role;
select is((select count(*) from private.products where slug='inventory-must-rollback'),0::bigint,'M Product rolled back with Inventory failure');

select * from finish();
rollback;

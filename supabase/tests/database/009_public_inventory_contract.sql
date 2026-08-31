begin;
select plan(22);

insert into private.categories(id, name, normalized_name, sort_order)
values ('public-inventory-test', 'Public Inventory Test', 'public-inventory-test', 9000);

insert into private.products(
  id, sku, slug, name, category_id, status, is_available, is_featured,
  sale_type, price_mode, price_cents, currency, properties, cautions,
  ingredients, gluten_statement, sort_order
)
values
  (9101, 'PRIVATE-9101', 'public-untracked', 'Public Untracked', 'public-inventory-test', 'active', true, false, 'bulk', 'per_kg', 1000, 'BRL', array[]::text[], null, null, null, 10),
  (9102, 'PRIVATE-9102', 'public-tracked-positive', 'Public Tracked Positive', 'public-inventory-test', 'active', true, false, 'unit', 'per_unit', 2000, 'BRL', array['Property'], array['Caution'], array['Ingredient'], 'Gluten statement', 20),
  (9103, 'PRIVATE-9103', 'public-tracked-zero', 'Public Tracked Zero', 'public-inventory-test', 'active', true, false, 'bulk', 'per_kg', 3000, 'BRL', array[]::text[], null, null, null, 30),
  (9104, 'PRIVATE-9104', 'public-draft', 'Public Draft', 'public-inventory-test', 'draft', true, false, 'bulk', 'per_kg', 4000, 'BRL', array[]::text[], null, null, null, 40),
  (9105, 'PRIVATE-9105', 'public-inactive', 'Public Inactive', 'public-inventory-test', 'inactive', true, false, 'bulk', 'per_kg', 5000, 'BRL', array[]::text[], null, null, null, 50),
  (9106, 'PRIVATE-9106', 'public-archived', 'Public Archived', 'public-inventory-test', 'archived', true, false, 'bulk', 'per_kg', 6000, 'BRL', array[]::text[], null, null, null, 60);

insert into private.inventory(product_id, tracking_mode, available_quantity)
values
  (9101, 'untracked', null),
  (9102, 'tracked', 25),
  (9103, 'tracked', 0),
  (9104, 'untracked', null),
  (9105, 'untracked', null),
  (9106, 'untracked', null);

select ok(not has_table_privilege('anon', 'private.inventory', 'SELECT'), 'anon cannot select private Inventory');

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon","aal":"aal1"}', true);

select ok(has_function_privilege('anon', 'api.list_public_products()', 'EXECUTE'), 'anon can execute public product RPC');
select is((select count(*) from api.list_public_products() p where p->>'slug' like 'public-%'), 3::bigint, 'only active sentinel Products are public');
select results_eq(
  $$select p->>'slug' from api.list_public_products() p where p->>'slug' like 'public-%'$$,
  $$values ('public-untracked'::text), ('public-tracked-positive'::text), ('public-tracked-zero'::text)$$,
  'public Product ordering is preserved'
);

select is((select p->'inventory'->>'trackingMode' from api.list_public_products() p where p->>'slug'='public-untracked'), 'untracked', 'untracked mode is exposed');
select ok((select p->'inventory' ? 'availableQuantity' from api.list_public_products() p where p->>'slug'='public-untracked'), 'untracked quantity key is present');
select ok((select p->'inventory'->'availableQuantity' = 'null'::jsonb from api.list_public_products() p where p->>'slug'='public-untracked'), 'untracked quantity is JSON null');
select is((select p->>'availabilityStatus' from api.list_public_products() p where p->>'slug'='public-untracked'), 'available', 'untracked available Product remains available');

select is((select p->'inventory'->>'trackingMode' from api.list_public_products() p where p->>'slug'='public-tracked-positive'), 'tracked', 'tracked mode is exposed');
select is((select (p->'inventory'->>'availableQuantity')::integer from api.list_public_products() p where p->>'slug'='public-tracked-positive'), 25, 'tracked positive quantity is exact');
select is((select p->>'availabilityStatus' from api.list_public_products() p where p->>'slug'='public-tracked-positive'), 'available', 'tracked positive Product is available');
select is((select p->'pricePolicy'->>'mode' from api.list_public_products() p where p->>'slug'='public-tracked-positive'), 'per_unit', 'pricePolicy shape is preserved');
select is((select p->'category'->>'id' from api.list_public_products() p where p->>'slug'='public-tracked-positive'), 'public-inventory-test', 'category shape is preserved');
select is((select p->>'glutenStatement' from api.list_public_products() p where p->>'slug'='public-tracked-positive'), 'Gluten statement', 'editorial fields are preserved');

select is((select p->'inventory'->>'trackingMode' from api.list_public_products() p where p->>'slug'='public-tracked-zero'), 'tracked', 'tracked zero mode is exposed');
select is((select (p->'inventory'->>'availableQuantity')::integer from api.list_public_products() p where p->>'slug'='public-tracked-zero'), 0, 'tracked zero remains zero');
select is((select p->>'availabilityStatus' from api.list_public_products() p where p->>'slug'='public-tracked-zero'), 'unavailable', 'tracked zero Product is unavailable');

select ok(not ((select p from api.list_public_products() p where p->>'slug'='public-untracked') ? 'sku'), 'public Product omits SKU');
select ok(not ((select p from api.list_public_products() p where p->>'slug'='public-untracked') ? 'version'), 'public Product omits Product version');
select ok(not ((select p->'inventory' from api.list_public_products() p where p->>'slug'='public-untracked') ? 'version'), 'public Inventory omits version');
select ok(not ((select p from api.list_public_products() p where p->>'slug'='public-untracked') ?| array['audit', 'status', 'admin']), 'public Product omits audit, status, and admin fields');
select ok(not ((select p->'inventory' from api.list_public_products() p where p->>'slug'='public-untracked') ? 'stockUnit'), 'stockUnit remains derived from saleType');

reset role;
select * from finish();
rollback;

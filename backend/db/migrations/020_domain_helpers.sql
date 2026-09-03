-- Ported from 20260821190300_admin_rpcs.sql.
set role catalog_owner;
create or replace function private.reject_unknown_keys(payload jsonb, allowed text[])
returns void language plpgsql immutable set search_path = ''
as $$
declare unknown_keys text[];
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception using errcode = '22023', message = 'PAYLOAD_MUST_BE_OBJECT';
  end if;
  select array_agg(key order by key) into unknown_keys
  from jsonb_object_keys(payload) key where not (key = any(allowed));
  if unknown_keys is not null then
    raise exception using errcode = '22023', message = 'UNKNOWN_FIELDS', detail = array_to_string(unknown_keys, ',');
  end if;
end;
$$;

create or replace function private.product_result(product_row private.products, inventory_row private.inventory default null)
returns jsonb language sql stable strict set search_path = ''
as $$ select jsonb_build_object(
  'product', jsonb_build_object(
    'id', product_row.id, 'sku', product_row.sku, 'slug', product_row.slug,
    'name', product_row.name, 'categoryId', product_row.category_id,
    'status', product_row.status, 'isAvailable', product_row.is_available,
    'isFeatured', product_row.is_featured, 'saleType', product_row.sale_type,
    'pricePolicy', jsonb_build_object('mode', product_row.price_mode, 'priceCents', product_row.price_cents, 'currency', product_row.currency),
    'imagePrimary', product_row.image_primary, 'shortDescription', product_row.short_description,
    'description', product_row.description, 'usageSuggestion', product_row.usage_suggestion,
    'properties', product_row.properties, 'cautions', product_row.cautions,
    'ingredients', product_row.ingredients, 'glutenStatement', product_row.gluten_statement,
    'sortOrder', product_row.sort_order, 'version', product_row.version
  ),
  'inventory', case when inventory_row is null then null else jsonb_build_object(
    'productId', inventory_row.product_id, 'trackingMode', inventory_row.tracking_mode,
    'availableQuantity', inventory_row.available_quantity,
    'stockUnit', case product_row.sale_type when 'bulk' then 'gram' else 'unit' end,
    'version', inventory_row.version
  ) end
); $$;


revoke all on function private.reject_unknown_keys(jsonb, text[]) from public;
revoke all on function private.product_result(private.products, private.inventory) from public;
reset role;


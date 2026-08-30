create or replace function api.admin_list_categories()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_active_admin();

  return (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', category.id,
          'name', category.name,
          'sortOrder', category.sort_order,
          'version', category.version,
          'createdAt', category.created_at,
          'updatedAt', category.updated_at
        )
        order by category.sort_order, category.id
      ),
      '[]'::jsonb
    )
    from private.categories as category
  );
end;
$$;

create or replace function api.admin_list_products()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  perform private.require_active_admin();

  if exists (
    select 1
    from private.products as product
    where (
      select count(*)
      from private.inventory as inventory
      where inventory.product_id = product.id
    ) <> 1
  ) then
    raise exception using
      errcode = 'P0001',
      message = 'INVENTORY_INTEGRITY_ERROR';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'product', jsonb_build_object(
          'id', product.id,
          'sku', product.sku,
          'slug', product.slug,
          'name', product.name,
          'categoryId', product.category_id,
          'status', product.status,
          'isAvailable', product.is_available,
          'isFeatured', product.is_featured,
          'saleType', product.sale_type,
          'pricePolicy', jsonb_build_object(
            'mode', product.price_mode,
            'priceCents', product.price_cents,
            'currency', product.currency
          ),
          'bulkConfig', null,
          'unitConfig', null,
          'imagePrimary', product.image_primary,
          'shortDescription', product.short_description,
          'description', product.description,
          'usageSuggestion', product.usage_suggestion,
          'properties', product.properties,
          'cautions', product.cautions,
          'ingredients', product.ingredients,
          'glutenStatement', product.gluten_statement,
          'sortOrder', product.sort_order,
          'version', product.version,
          'createdAt', product.created_at,
          'updatedAt', product.updated_at
        ),
        'inventory', jsonb_build_object(
          'productId', inventory.product_id,
          'trackingMode', inventory.tracking_mode,
          'availableQuantity', inventory.available_quantity,
          'stockUnit', case product.sale_type
            when 'bulk' then 'gram'
            when 'unit' then 'unit'
          end,
          'version', inventory.version,
          'updatedAt', inventory.updated_at
        )
      )
      order by product.sort_order nulls last, product.name, product.id
    ),
    '[]'::jsonb
  )
  into result
  from private.products as product
  join private.inventory as inventory on inventory.product_id = product.id;

  return result;
end;
$$;

revoke all on function api.admin_list_categories() from public, anon, authenticated;
revoke all on function api.admin_list_products() from public, anon, authenticated;

grant execute on function api.admin_list_categories() to authenticated;
grant execute on function api.admin_list_products() to authenticated;

create unique index products_sku_ci_unique on private.products (lower(sku));
create unique index products_slug_ci_unique on private.products (lower(slug));
create index categories_display_order_idx on private.categories (sort_order, id);
create index products_category_idx on private.products (category_id);
create index products_public_order_idx on private.products (status, sort_order, name, id);
create index audit_log_entity_idx on private.audit_log (entity_type, entity_id, occurred_at desc);
create index audit_log_actor_idx on private.audit_log (actor_user_id, occurred_at desc);

create or replace function private.category_audit_json(row_data private.categories)
returns jsonb language sql stable strict set search_path = ''
as $$ select jsonb_build_object(
  'id', row_data.id, 'name', row_data.name,
  'normalizedName', row_data.normalized_name,
  'sortOrder', row_data.sort_order, 'version', row_data.version
); $$;

create or replace function private.product_audit_json(row_data private.products)
returns jsonb language sql stable strict set search_path = ''
as $$ select jsonb_build_object(
  'id', row_data.id, 'sku', row_data.sku, 'slug', row_data.slug,
  'name', row_data.name, 'categoryId', row_data.category_id,
  'status', row_data.status, 'isAvailable', row_data.is_available,
  'isFeatured', row_data.is_featured, 'saleType', row_data.sale_type,
  'priceMode', row_data.price_mode, 'priceCents', row_data.price_cents,
  'currency', row_data.currency, 'sortOrder', row_data.sort_order,
  'version', row_data.version
); $$;

create or replace function private.inventory_audit_json(row_data private.inventory)
returns jsonb language sql stable strict set search_path = ''
as $$ select jsonb_build_object(
  'productId', row_data.product_id, 'trackingMode', row_data.tracking_mode,
  'availableQuantity', row_data.available_quantity, 'version', row_data.version
); $$;

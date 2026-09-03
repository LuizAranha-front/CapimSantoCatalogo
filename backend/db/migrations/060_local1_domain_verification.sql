-- Ported from:
-- 20260821190300_admin_rpcs.sql
-- 20260901200200_admin_order_rpcs.sql
-- Owner-only LOCAL-1 verification primitives. Identity-aware admin entry points
-- remain deferred to LOCAL-3 and these functions are not granted to runtime_api.
set role catalog_owner;
create or replace function private.local1_create_category(name text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor uuid; normalized text; new_row private.categories; next_order integer;
begin
  actor := null::uuid;
  if name is null or btrim(name) = '' or length(btrim(name)) > 160 then
    raise exception using errcode = '22023', message = 'INVALID_CATEGORY_NAME';
  end if;
  normalized := private.normalize_slug(name);
  if normalized = '' or length(normalized) > 120 then
    raise exception using errcode = '22023', message = 'INVALID_CATEGORY_ID';
  end if;
  perform pg_advisory_xact_lock(hashtext('private.categories.sort_order'));
  select coalesce(max(sort_order), -1) + 1 into next_order from private.categories;
  insert into private.categories(id, name, normalized_name, sort_order)
  values (normalized, btrim(name), normalized, next_order) returning * into new_row;
  insert into private.audit_log(actor_user_id, action, entity_type, entity_id, after_data)
  values (actor, 'category.create', 'category', new_row.id, private.category_audit_json(new_row));
  return jsonb_build_object('id', new_row.id, 'name', new_row.name,
    'normalizedName', new_row.normalized_name, 'sortOrder', new_row.sort_order, 'version', new_row.version);
end;
$$;

create or replace function private.local1_create_product(payload jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor uuid; new_id integer; sale text; new_product private.products; new_inventory private.inventory;
begin
  actor := null::uuid;
  perform private.reject_unknown_keys(payload, array[
    'slug','name','categoryId','isAvailable','isFeatured','saleType','priceCents','currency',
    'imagePrimary','shortDescription','description','usageSuggestion','properties','cautions',
    'ingredients','glutenStatement','sortOrder'
  ]);
  if not (payload ?& array['slug','name','categoryId','isAvailable','isFeatured','saleType','priceCents']) then
    raise exception using errcode = '22023', message = 'MISSING_REQUIRED_FIELDS';
  end if;
  if jsonb_typeof(payload->'isAvailable') <> 'boolean' or jsonb_typeof(payload->'isFeatured') <> 'boolean'
     or jsonb_typeof(payload->'priceCents') <> 'number' then
    raise exception using errcode = '22023', message = 'INVALID_FIELD_TYPE';
  end if;
  sale := payload->>'saleType';
  if sale not in ('bulk','unit') then raise exception using errcode='22023', message='INVALID_SALE_TYPE'; end if;
  if coalesce(payload->>'currency','BRL') <> 'BRL' then raise exception using errcode='22023', message='ONLY_BRL_SUPPORTED'; end if;
  new_id := nextval('private.products_id_seq'::regclass);
  insert into private.products(
    id, sku, slug, name, category_id, status, is_available, is_featured, sale_type,
    price_mode, price_cents, currency, image_primary, short_description, description,
    usage_suggestion, properties, cautions, ingredients, gluten_statement, sort_order
  ) values (
    new_id, 'CS-' || lpad(new_id::text, 5, '0'), payload->>'slug', payload->>'name', payload->>'categoryId',
    'draft', (payload->>'isAvailable')::boolean, (payload->>'isFeatured')::boolean, sale,
    case sale when 'bulk' then 'per_kg' else 'per_unit' end, (payload->>'priceCents')::integer, 'BRL',
    payload->>'imagePrimary', payload->>'shortDescription', payload->>'description', payload->>'usageSuggestion',
    coalesce(array(select jsonb_array_elements_text(payload->'properties')), '{}'::text[]),
    case when payload ? 'cautions' and payload->'cautions' <> 'null'::jsonb then array(select jsonb_array_elements_text(payload->'cautions')) else null end,
    case when payload ? 'ingredients' and payload->'ingredients' <> 'null'::jsonb then array(select jsonb_array_elements_text(payload->'ingredients')) else null end,
    payload->>'glutenStatement', case when payload ? 'sortOrder' and payload->'sortOrder' <> 'null'::jsonb then (payload->>'sortOrder')::integer else null end
  ) returning * into new_product;
  insert into private.inventory(product_id, tracking_mode, available_quantity)
  values (new_product.id, 'untracked', null) returning * into new_inventory;
  insert into private.audit_log(actor_user_id, action, entity_type, entity_id, after_data)
  values (actor, 'product.create', 'product', new_product.id::text,
    private.product_audit_json(new_product) || jsonb_build_object('inventory', private.inventory_audit_json(new_inventory)));
  return private.product_result(new_product, new_inventory);
end;
$$;

create or replace function private.local1_update_product(product_id integer, expected_version bigint, patch jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor uuid; old_row private.products; new_row private.products; inv private.inventory; new_sale text;
begin
  actor := null::uuid;
  perform private.reject_unknown_keys(patch, array[
    'slug','name','categoryId','isAvailable','isFeatured','saleType','priceCents','currency',
    'imagePrimary','shortDescription','description','usageSuggestion','properties','cautions',
    'ingredients','glutenStatement','sortOrder'
  ]);
  if patch = '{}'::jsonb then raise exception using errcode='22023', message='EMPTY_PATCH'; end if;
  select * into old_row from private.products where id = product_id;
  if not found or old_row.version <> expected_version then raise exception using errcode='40001', message='STALE_PRODUCT_VERSION'; end if;
  if patch ? 'slug' and old_row.status <> 'draft' then raise exception using errcode='22023', message='SLUG_IMMUTABLE_AFTER_DRAFT'; end if;
  if patch ? 'isAvailable' and jsonb_typeof(patch->'isAvailable') <> 'boolean'
     or patch ? 'isFeatured' and jsonb_typeof(patch->'isFeatured') <> 'boolean'
     or patch ? 'priceCents' and jsonb_typeof(patch->'priceCents') <> 'number' then
    raise exception using errcode='22023', message='INVALID_FIELD_TYPE';
  end if;
  new_sale := case when patch ? 'saleType' then patch->>'saleType' else old_row.sale_type end;
  if new_sale not in ('bulk','unit') then raise exception using errcode='22023', message='INVALID_SALE_TYPE'; end if;
  if patch ? 'currency' and patch->>'currency' <> 'BRL' then raise exception using errcode='22023', message='ONLY_BRL_SUPPORTED'; end if;
  update private.products set
    slug=case when patch?'slug' then patch->>'slug' else slug end,
    name=case when patch?'name' then patch->>'name' else name end,
    category_id=case when patch?'categoryId' then patch->>'categoryId' else category_id end,
    is_available=case when patch?'isAvailable' then (patch->>'isAvailable')::boolean else is_available end,
    is_featured=case when patch?'isFeatured' then (patch->>'isFeatured')::boolean else is_featured end,
    sale_type=new_sale, price_mode=case new_sale when 'bulk' then 'per_kg' else 'per_unit' end,
    price_cents=case when patch?'priceCents' then (patch->>'priceCents')::integer else price_cents end,
    currency=case when patch?'currency' then patch->>'currency' else currency end,
    image_primary=case when patch?'imagePrimary' then patch->>'imagePrimary' else image_primary end,
    short_description=case when patch?'shortDescription' then patch->>'shortDescription' else short_description end,
    description=case when patch?'description' then patch->>'description' else description end,
    usage_suggestion=case when patch?'usageSuggestion' then patch->>'usageSuggestion' else usage_suggestion end,
    properties=case when patch?'properties' then array(select jsonb_array_elements_text(patch->'properties')) else properties end,
    cautions=case when patch?'cautions' then case when patch->'cautions'='null'::jsonb then null else array(select jsonb_array_elements_text(patch->'cautions')) end else cautions end,
    ingredients=case when patch?'ingredients' then case when patch->'ingredients'='null'::jsonb then null else array(select jsonb_array_elements_text(patch->'ingredients')) end else ingredients end,
    gluten_statement=case when patch?'glutenStatement' then patch->>'glutenStatement' else gluten_statement end,
    sort_order=case when patch?'sortOrder' then case when patch->'sortOrder'='null'::jsonb then null else (patch->>'sortOrder')::integer end else sort_order end,
    version=version+1, updated_at=now()
  where id=product_id and version=expected_version returning * into new_row;
  if not found then raise exception using errcode='40001', message='STALE_PRODUCT_VERSION'; end if;
  select * into inv from private.inventory where inventory.product_id = new_row.id;
  insert into private.audit_log(actor_user_id, action, entity_type, entity_id, before_data, after_data)
  values(actor, 'product.update', 'product', new_row.id::text, private.product_audit_json(old_row), private.product_audit_json(new_row));
  return private.product_result(new_row, inv);
end;
$$;

create or replace function private.local1_change_product_lifecycle(product_id integer, expected_version bigint, action text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor uuid; old_row private.products; new_row private.products; inv private.inventory; target text;
begin
  actor := null::uuid;
  select * into old_row from private.products where id=product_id;
  if not found or old_row.version<>expected_version then raise exception using errcode='40001', message='STALE_PRODUCT_VERSION'; end if;
  target := case
    when action='publish' and old_row.status='draft' then 'active'
    when action='deactivate' and old_row.status='active' then 'inactive'
    when action='reactivate' and old_row.status='inactive' then 'active'
    when action='archive' and old_row.status in ('draft','active','inactive') then 'archived'
    else null end;
  if target is null then raise exception using errcode='22023', message='INVALID_LIFECYCLE_TRANSITION'; end if;
  if action='publish' and old_row.price_cents<=0 then raise exception using errcode='22023', message='PUBLICATION_PRICE_REQUIRED'; end if;
  update private.products set status=target, version=version+1, updated_at=now()
  where id=product_id and version=expected_version returning * into new_row;
  if not found then raise exception using errcode='40001', message='STALE_PRODUCT_VERSION'; end if;
  select * into inv from private.inventory where inventory.product_id=new_row.id;
  insert into private.audit_log(actor_user_id,action,entity_type,entity_id,before_data,after_data)
  values(actor,'product.lifecycle.'||action,'product',new_row.id::text,private.product_audit_json(old_row),private.product_audit_json(new_row));
  return private.product_result(new_row,inv);
end;
$$;

create or replace function private.local1_update_inventory(product_id integer, expected_version bigint, tracking_mode text, available_quantity integer)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor uuid; product_row private.products; old_row private.inventory; new_row private.inventory;
begin
  actor:=null::uuid;
  select * into product_row from private.products where id=product_id;
  if not found then raise exception using errcode='23503', message='PRODUCT_NOT_FOUND'; end if;
  select * into old_row from private.inventory where inventory.product_id=local1_update_inventory.product_id;
  if not found or old_row.version<>expected_version then raise exception using errcode='40001', message='STALE_INVENTORY_VERSION'; end if;
  update private.inventory set tracking_mode=local1_update_inventory.tracking_mode,
    available_quantity=local1_update_inventory.available_quantity, version=version+1, updated_at=now()
  where inventory.product_id=local1_update_inventory.product_id and version=expected_version returning * into new_row;
  insert into private.audit_log(actor_user_id,action,entity_type,entity_id,before_data,after_data)
  values(actor,'inventory.update','inventory',new_row.product_id::text,private.inventory_audit_json(old_row),private.inventory_audit_json(new_row));
  return private.product_result(product_row,new_row)->'inventory';
end;
$$;


create or replace function private.admin_order_result(order_row private.orders)
returns jsonb
language sql
stable
strict
set search_path = ''
as $$
  select jsonb_build_object(
    'id', order_row.id,
    'orderCode', order_row.public_code,
    'status', order_row.status,
    'version', order_row.version,
    'totalCents', order_row.total_cents,
    'customer', jsonb_build_object(
      'name', order_row.customer_name,
      'phone', order_row.customer_phone
    ),
    'fulfillment', case order_row.fulfillment_type
      when 'pickup' then jsonb_build_object('type', 'pickup')
      else jsonb_strip_nulls(jsonb_build_object(
        'type', 'delivery',
        'street', order_row.delivery_street,
        'number', order_row.delivery_number,
        'neighborhood', order_row.delivery_neighborhood,
        'complement', order_row.delivery_complement
      ))
    end,
    'notes', order_row.notes,
    'items', coalesce((
      select jsonb_agg(
        jsonb_strip_nulls(jsonb_build_object(
          'id', item.id,
          'productId', item.product_id,
          'productName', item.product_name,
          'productSku', item.product_sku,
          'saleType', item.sale_type,
          'weightGrams', item.weight_grams,
          'quantity', item.quantity,
          'selectionPriceCents', item.selection_price_cents,
          'lineTotalCents', item.line_total_cents,
          'inventoryQuantity', item.inventory_quantity,
          'inventoryTrackingMode', item.inventory_tracking_mode
        )) order by item.id
      )
      from private.order_items item
      where item.order_id = order_row.id
    ), '[]'::jsonb),
    'createdAt', order_row.created_at,
    'updatedAt', order_row.updated_at
  );
$$;


create or replace function private.local1_change_order_lifecycle(
  order_id bigint,
  expected_version bigint,
  action text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor uuid;
  old_order private.orders;
  new_order private.orders;
  product_row private.products;
  inventory_row private.inventory;
  demand_row record;
  target_status text;
  item_count bigint;
  adjustments jsonb := '[]'::jsonb;
  restore_skipped jsonb := '[]'::jsonb;
  restored_value bigint;
begin
  actor := null::uuid;
  if order_id is null or order_id <= 0 then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_ID';
  end if;
  if expected_version is null or expected_version <= 0 then
    raise exception using errcode = '22023', message = 'ORDER_STALE';
  end if;
  if action is null or action not in ('confirm', 'cancel', 'complete') then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_ACTION';
  end if;

  select * into old_order
  from private.orders
  where id = order_id
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;
  if old_order.version <> expected_version then
    raise exception using errcode = '40001', message = 'ORDER_STALE';
  end if;

  target_status := case action
    when 'confirm' then 'confirmed'
    when 'cancel' then 'cancelled'
    when 'complete' then 'completed'
  end;
  if not private.is_valid_order_transition(old_order.status, target_status) then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_TRANSITION';
  end if;

  if action = 'confirm' then
    if not exists (select 1 from private.order_items item where item.order_id = old_order.id) then
      raise exception using errcode = 'P0001', message = 'INVALID_INVENTORY';
    end if;

    -- Product and inventory locks are acquired in ascending product_id order.
    for demand_row in
      select item.product_id, item.sale_type, sum(item.inventory_quantity::bigint) demand
      from private.order_items item
      where item.order_id = old_order.id
      group by item.product_id, item.sale_type
      order by item.product_id asc nulls first
    loop
      if demand_row.product_id is null then
        raise exception using errcode = 'P0001', message = 'PRODUCT_NOT_FOUND';
      end if;
      select * into product_row
      from private.products
      where id = demand_row.product_id
      for share;
      if not found then
        raise exception using errcode = 'P0001', message = 'PRODUCT_NOT_FOUND';
      end if;
      if product_row.status <> 'active' then
        raise exception using errcode = 'P0001', message = 'PRODUCT_NOT_PUBLIC';
      end if;
      if not product_row.is_available then
        raise exception using errcode = 'P0001', message = 'PRODUCT_UNAVAILABLE';
      end if;
      if product_row.sale_type <> demand_row.sale_type then
        raise exception using errcode = 'P0001', message = 'SALE_TYPE_MISMATCH';
      end if;

      select * into inventory_row
      from private.inventory
      where product_id = demand_row.product_id
      for update;
      if not found
         or inventory_row.tracking_mode not in ('tracked', 'untracked')
         or inventory_row.tracking_mode = 'tracked' and inventory_row.available_quantity is null
         or inventory_row.tracking_mode = 'untracked' and inventory_row.available_quantity is not null then
        raise exception using errcode = 'P0001', message = 'INVALID_INVENTORY';
      end if;
      if inventory_row.tracking_mode = 'tracked' then
        if inventory_row.available_quantity::bigint < demand_row.demand then
          raise exception using errcode = 'P0001', message = 'INSUFFICIENT_STOCK';
        end if;
        update private.inventory
        set available_quantity = available_quantity - demand_row.demand::integer,
            version = version + 1,
            updated_at = now()
        where product_id = demand_row.product_id;
        adjustments := adjustments || jsonb_build_array(jsonb_build_object(
          'productId', demand_row.product_id,
          'inventoryQuantity', demand_row.demand,
          'trackingMode', 'tracked',
          'operation', 'decrement'
        ));
      else
        adjustments := adjustments || jsonb_build_array(jsonb_build_object(
          'productId', demand_row.product_id,
          'trackingMode', 'untracked',
          'operation', 'none'
        ));
      end if;
      update private.order_items as order_item
      set inventory_tracking_mode = inventory_row.tracking_mode
      where order_item.order_id = old_order.id
        and order_item.product_id = demand_row.product_id;
    end loop;

  elsif action = 'cancel' and old_order.status = 'confirmed' then
    for demand_row in
      select item.product_id, sum(item.inventory_quantity::bigint) demand
      from private.order_items item
      where item.order_id = old_order.id
        and item.inventory_tracking_mode = 'tracked'
      group by item.product_id
      order by item.product_id asc nulls first
    loop
      if demand_row.product_id is null then
        raise exception using errcode = 'P0001', message = 'INVALID_INVENTORY';
      end if;
      select * into inventory_row
      from private.inventory
      where product_id = demand_row.product_id
      for update;
      if not found then
        raise exception using errcode = 'P0001', message = 'INVALID_INVENTORY';
      end if;
      if inventory_row.tracking_mode = 'tracked' then
        if inventory_row.available_quantity is null then
          raise exception using errcode = 'P0001', message = 'INVALID_INVENTORY';
        end if;
        restored_value := inventory_row.available_quantity::bigint + demand_row.demand;
        if restored_value > 2147483647 then
          raise exception using errcode = '22003', message = 'INVENTORY_OVERFLOW';
        end if;
        update private.inventory
        set available_quantity = restored_value::integer,
            version = version + 1,
            updated_at = now()
        where product_id = demand_row.product_id;
        adjustments := adjustments || jsonb_build_array(jsonb_build_object(
          'productId', demand_row.product_id,
          'inventoryQuantity', demand_row.demand,
          'trackingMode', 'tracked',
          'operation', 'restore'
        ));
      elsif inventory_row.tracking_mode = 'untracked'
            and inventory_row.available_quantity is null then
        restore_skipped := restore_skipped || jsonb_build_array(jsonb_build_object(
          'productId', demand_row.product_id,
          'operation', 'restore_skipped',
          'reason', 'CURRENT_INVENTORY_UNTRACKED'
        ));
      else
        raise exception using errcode = 'P0001', message = 'INVALID_INVENTORY';
      end if;
    end loop;
  end if;

  update private.orders
  set status = target_status,
      version = version + 1,
      updated_at = now()
  where id = old_order.id and version = expected_version
  returning * into new_order;
  if not found then
    raise exception using errcode = '40001', message = 'ORDER_STALE';
  end if;

  select count(*) into item_count
  from private.order_items item
  where item.order_id = new_order.id;
  insert into private.audit_log(
    actor_user_id, action, entity_type, entity_id, before_data, after_data
  ) values (
    actor,
    'order.lifecycle.' || action,
    'order',
    new_order.id::text,
    private.order_audit_json(old_order),
    private.order_audit_json(new_order) || jsonb_build_object(
      'itemCount', item_count,
      'inventoryAdjustments', adjustments,
      'inventoryRestoreSkipped', restore_skipped
    )
  );

  return private.admin_order_result(new_order);
end;
$$;


revoke all on function private.local1_create_category(text) from public;
revoke all on function private.local1_create_product(jsonb) from public;
revoke all on function private.local1_update_product(integer,bigint,jsonb) from public;
revoke all on function private.local1_change_product_lifecycle(integer,bigint,text) from public;
revoke all on function private.local1_update_inventory(integer,bigint,text,integer) from public;
revoke all on function private.admin_order_result(private.orders) from public;
revoke all on function private.local1_change_order_lifecycle(bigint,bigint,text) from public;
reset role;


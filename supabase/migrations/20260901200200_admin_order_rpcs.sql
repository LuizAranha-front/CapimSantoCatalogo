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

create or replace function api.admin_list_orders(
  status_filter text default null,
  limit_count integer default 50,
  offset_count integer default 0
)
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
  if status_filter is not null
     and status_filter not in ('pending', 'confirmed', 'cancelled', 'completed') then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_STATUS_FILTER';
  end if;
  if limit_count is null or limit_count < 1 or limit_count > 100
     or offset_count is null or offset_count < 0 then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_PAGINATION';
  end if;

  select jsonb_build_object(
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', page.id,
        'orderCode', page.public_code,
        'status', page.status,
        'customerName', page.customer_name,
        'fulfillmentType', page.fulfillment_type,
        'totalCents', page.total_cents,
        'itemCount', page.item_count,
        'version', page.version,
        'createdAt', page.created_at,
        'updatedAt', page.updated_at
      ) order by page.created_at desc, page.id desc)
      from (
        select orders.*, (
          select count(*) from private.order_items item where item.order_id = orders.id
        ) as item_count
        from private.orders orders
        where status_filter is null or orders.status = status_filter
        order by orders.created_at desc, orders.id desc
        limit limit_count offset offset_count
      ) page
    ), '[]'::jsonb),
    'totalCount', (
      select count(*) from private.orders orders
      where status_filter is null or orders.status = status_filter
    )
  ) into result;
  return result;
end;
$$;

create or replace function api.admin_get_order(order_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  order_row private.orders;
begin
  perform private.require_active_admin();
  if order_id is null or order_id <= 0 then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_ID';
  end if;
  select * into order_row from private.orders where id = order_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;
  return private.admin_order_result(order_row);
end;
$$;

create or replace function api.admin_change_order_lifecycle(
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
  actor := private.require_active_admin();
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

revoke all on function private.admin_order_result(private.orders)
  from public, anon, authenticated;
revoke all on function api.admin_list_orders(text, integer, integer)
  from public, anon, authenticated;
revoke all on function api.admin_get_order(bigint)
  from public, anon, authenticated;
revoke all on function api.admin_change_order_lifecycle(bigint, bigint, text)
  from public, anon, authenticated;

grant execute on function api.admin_list_orders(text, integer, integer)
  to authenticated;
grant execute on function api.admin_get_order(bigint)
  to authenticated;
grant execute on function api.admin_change_order_lifecycle(bigint, bigint, text)
  to authenticated;

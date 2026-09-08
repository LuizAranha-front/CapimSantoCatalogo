-- LOCAL-6 only: session-derived administrative order entry points.
set role catalog_owner;

create or replace function private.local6_admin_order_result(o private.orders)
returns jsonb language sql stable strict set search_path=''
as $$ select pg_catalog.jsonb_build_object(
  'id',o.id,'orderCode',o.public_code,'status',o.status,'version',o.version,'totalCents',o.total_cents,
  'customer',pg_catalog.jsonb_build_object('name',o.customer_name,'phone',o.customer_phone),
  'fulfillment',case when o.fulfillment_type='pickup' then pg_catalog.jsonb_build_object('type','pickup') else pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('type','delivery','street',o.delivery_street,'number',o.delivery_number,'neighborhood',o.delivery_neighborhood,'complement',o.delivery_complement)) end,
  'notes',o.notes,
  'items',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'id',i.id,'productId',i.product_id,'productName',i.product_name,'productSku',i.product_sku,
    'saleType',i.sale_type,'weightGrams',i.weight_grams,'quantity',i.quantity,
    'selectionPriceCents',i.selection_price_cents,'lineTotalCents',i.line_total_cents,
    'inventoryQuantity',i.inventory_quantity,'inventoryTrackingMode',i.inventory_tracking_mode)) order by i.id)
    from private.order_items i where i.order_id=o.id),'[]'::jsonb),
  'createdAt',o.created_at,'updatedAt',o.updated_at) $$;

create or replace function api.local6_admin_orders_list(p_actor uuid,p_status text default null,p_limit integer default 25,p_offset integer default 0,p_view text default 'active',p_from date default null,p_to date default null)
returns jsonb language plpgsql stable security definer set search_path=''
as $$ declare result jsonb; lower_bound timestamptz; upper_bound timestamptz;
begin
  perform private.local4_require_actor(p_actor);
  if p_view not in ('all','active','history') or p_status is not null and p_status not in ('pending','confirmed','cancelled','completed')
    or p_view='active' and p_status in ('cancelled','completed') or p_view='history' and p_status in ('pending','confirmed')
    or p_from is not null and p_to is not null and p_from>p_to or p_limit is null or p_limit<1 or p_limit>100 or p_offset is null or p_offset<0
  then raise exception using errcode='22023',message='INVALID_ORDER_FILTER'; end if;
  lower_bound:=p_from::timestamp at time zone 'America/Fortaleza'; upper_bound:=(p_to+1)::timestamp at time zone 'America/Fortaleza';
  with filtered as materialized(select o.* from private.orders o where
    (p_view='all' or p_view='active' and o.status in ('pending','confirmed') or p_view='history' and o.status in ('completed','cancelled'))
    and (p_status is null or o.status=p_status) and (lower_bound is null or o.created_at>=lower_bound) and (upper_bound is null or o.created_at<upper_bound)),
  page as(select f.*,(select count(*) from private.order_items i where i.order_id=f.id) item_count from filtered f
    order by case when p_view='active' and f.status='pending' then 0 when p_view='active' then 1 else 0 end,f.created_at desc,f.id desc limit p_limit offset p_offset)
  select pg_catalog.jsonb_build_object(
    'orders',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',p.id,'orderCode',p.public_code,'status',p.status,'customerName',p.customer_name,'fulfillmentType',p.fulfillment_type,'totalCents',p.total_cents,'itemCount',p.item_count,'version',p.version,'createdAt',p.created_at,'updatedAt',p.updated_at) order by case when p_view='active' and p.status='pending' then 0 when p_view='active' then 1 else 0 end,p.created_at desc,p.id desc) from page p),'[]'::jsonb),
    'totalCount',(select count(*) from filtered),
    'counts',case when p_view='active' then (select pg_catalog.jsonb_build_object('pending',count(*) filter(where o.status='pending'),'confirmed',count(*) filter(where o.status='confirmed')) from private.orders o where o.status in ('pending','confirmed') and (lower_bound is null or o.created_at>=lower_bound) and (upper_bound is null or o.created_at<upper_bound)) else null end) into result;
  return result;
end $$;

create or replace function api.local6_admin_order_detail(p_actor uuid,p_order_id bigint)
returns jsonb language plpgsql stable security definer set search_path=''
as $$ declare o private.orders; begin
  perform private.local4_require_actor(p_actor);
  if p_order_id is null or p_order_id<1 then raise exception using errcode='22023',message='INVALID_ORDER_ID'; end if;
  select * into o from private.orders where id=p_order_id;
  if not found then raise exception using errcode='P0001',message='ORDER_NOT_FOUND'; end if;
  return private.local6_admin_order_result(o);
end $$;

create or replace function api.local6_admin_order_transition(p_actor uuid,p_order_id bigint,p_expected_version bigint,p_action text)
returns jsonb language plpgsql volatile security definer set search_path=''
as $$ declare old_o private.orders; new_o private.orders; target text; demand record; inv private.inventory; product private.products; restored bigint; adjustments jsonb:='[]'; skipped jsonb:='[]'; item_count bigint;
begin
  perform private.local4_require_actor(p_actor);
  if p_order_id is null or p_order_id<1 then raise exception using errcode='22023',message='INVALID_ORDER_ID'; end if;
  if p_expected_version is null or p_expected_version<1 then raise exception using errcode='22023',message='ORDER_STALE'; end if;
  if p_action not in ('confirm','cancel','complete') then raise exception using errcode='22023',message='INVALID_ORDER_ACTION'; end if;
  select * into old_o from private.orders where id=p_order_id for update;
  if not found then raise exception using errcode='P0001',message='ORDER_NOT_FOUND'; end if;
  if old_o.version<>p_expected_version then raise exception using errcode='40001',message='ORDER_STALE'; end if;
  target:=case p_action when 'confirm' then 'confirmed' when 'cancel' then 'cancelled' else 'completed' end;
  if not private.is_valid_order_transition(old_o.status,target) then raise exception using errcode='22023',message='INVALID_ORDER_TRANSITION'; end if;
  if p_action='confirm' then
    if not exists(select 1 from private.order_items i where i.order_id=old_o.id) then raise exception using errcode='P0001',message='INVALID_INVENTORY'; end if;
    for demand in select i.product_id,i.sale_type,sum(i.inventory_quantity::bigint) qty from private.order_items i where i.order_id=old_o.id group by i.product_id,i.sale_type order by i.product_id nulls first loop
      if demand.product_id is null then raise exception using errcode='P0001',message='PRODUCT_NOT_FOUND'; end if;
      select * into product from private.products where id=demand.product_id for share;
      if not found then raise exception using errcode='P0001',message='PRODUCT_NOT_FOUND'; end if;
      if product.status<>'active' then raise exception using errcode='P0001',message='PRODUCT_NOT_PUBLIC'; end if;
      if not product.is_available then raise exception using errcode='P0001',message='PRODUCT_UNAVAILABLE'; end if;
      if product.sale_type<>demand.sale_type then raise exception using errcode='P0001',message='SALE_TYPE_MISMATCH'; end if;
      select * into inv from private.inventory where product_id=demand.product_id for update;
      if not found or inv.tracking_mode='tracked' and inv.available_quantity is null or inv.tracking_mode='untracked' and inv.available_quantity is not null then raise exception using errcode='P0001',message='INVALID_INVENTORY'; end if;
      if inv.tracking_mode='tracked' then
        if inv.available_quantity::bigint<demand.qty then raise exception using errcode='P0001',message='INSUFFICIENT_STOCK'; end if;
        update private.inventory set available_quantity=available_quantity-demand.qty::integer,version=version+1,updated_at=now() where product_id=demand.product_id;
        adjustments:=adjustments||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('productId',demand.product_id,'inventoryQuantity',demand.qty,'trackingMode','tracked','operation','decrement'));
      else adjustments:=adjustments||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('productId',demand.product_id,'trackingMode','untracked','operation','none')); end if;
      update private.order_items set inventory_tracking_mode=inv.tracking_mode where order_id=old_o.id and product_id=demand.product_id;
    end loop;
  elsif p_action='cancel' and old_o.status='confirmed' then
    for demand in select i.product_id,sum(i.inventory_quantity::bigint) qty from private.order_items i where i.order_id=old_o.id and i.inventory_tracking_mode='tracked' group by i.product_id order by i.product_id nulls first loop
      select * into inv from private.inventory where product_id=demand.product_id for update;
      if not found then raise exception using errcode='P0001',message='INVALID_INVENTORY'; end if;
      if inv.tracking_mode='tracked' and inv.available_quantity is not null then
        restored:=inv.available_quantity::bigint+demand.qty; if restored>2147483647 then raise exception using errcode='22003',message='INVENTORY_OVERFLOW'; end if;
        update private.inventory set available_quantity=restored::integer,version=version+1,updated_at=now() where product_id=demand.product_id;
        adjustments:=adjustments||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('productId',demand.product_id,'inventoryQuantity',demand.qty,'trackingMode','tracked','operation','restore'));
      elsif inv.tracking_mode='untracked' and inv.available_quantity is null then skipped:=skipped||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('productId',demand.product_id,'operation','restore_skipped','reason','CURRENT_INVENTORY_UNTRACKED'));
      else raise exception using errcode='P0001',message='INVALID_INVENTORY'; end if;
    end loop;
  end if;
  update private.orders set status=target,version=version+1,updated_at=now() where id=old_o.id and version=p_expected_version returning * into new_o;
  if not found then raise exception using errcode='40001',message='ORDER_STALE'; end if;
  select count(*) into item_count from private.order_items where order_id=new_o.id;
  insert into private.audit_log(actor_user_id,action,entity_type,entity_id,before_data,after_data) values(p_actor,'order.lifecycle.'||p_action,'order',new_o.id::text,private.order_audit_json(old_o),private.order_audit_json(new_o)||pg_catalog.jsonb_build_object('itemCount',item_count,'inventoryAdjustments',adjustments,'inventoryRestoreSkipped',skipped));
  return private.local6_admin_order_result(new_o);
end $$;

revoke all on function private.local6_admin_order_result(private.orders) from public;
revoke all on function api.local6_admin_orders_list(uuid,text,integer,integer,text,date,date),api.local6_admin_order_detail(uuid,bigint),api.local6_admin_order_transition(uuid,bigint,bigint,text) from public,catalog_test;
grant execute on function api.local6_admin_orders_list(uuid,text,integer,integer,text,date,date),api.local6_admin_order_detail(uuid,bigint),api.local6_admin_order_transition(uuid,bigint,bigint,text) to catalog_runtime_api;
reset role;

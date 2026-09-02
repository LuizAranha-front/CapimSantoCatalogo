drop function api.admin_list_orders(text, integer, integer);

create function api.admin_list_orders(
  status_filter text default null,
  limit_count integer default 50,
  offset_count integer default 0,
  view_filter text default 'all',
  date_from date default null,
  date_to date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
  lower_bound timestamptz;
  upper_bound timestamptz;
begin
  perform private.require_active_admin();

  if view_filter is null or view_filter not in ('all', 'active', 'history') then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_VIEW';
  end if;
  if status_filter is not null
     and status_filter not in ('pending', 'confirmed', 'cancelled', 'completed') then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_STATUS_FILTER';
  end if;
  if (view_filter = 'active' and status_filter in ('cancelled', 'completed'))
     or (view_filter = 'history' and status_filter in ('pending', 'confirmed')) then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_FILTER';
  end if;
  if date_from is not null and date_to is not null and date_from > date_to then
    raise exception using errcode = '22023', message = 'INVALID_DATE_RANGE';
  end if;
  if limit_count is null or limit_count < 1 or limit_count > 100
     or offset_count is null or offset_count < 0 then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_PAGINATION';
  end if;

  lower_bound := date_from::timestamp at time zone 'America/Fortaleza';
  upper_bound := (date_to + 1)::timestamp at time zone 'America/Fortaleza';

  with filtered_orders as materialized (
    select orders.*
    from private.orders orders
    where (view_filter = 'all'
           or view_filter = 'active' and orders.status in ('pending', 'confirmed')
           or view_filter = 'history' and orders.status in ('completed', 'cancelled'))
      and (status_filter is null or orders.status = status_filter)
      and (lower_bound is null or orders.created_at >= lower_bound)
      and (upper_bound is null or orders.created_at < upper_bound)
  ),
  page as (
    select filtered_orders.*,
      (select count(*)
       from private.order_items item
       where item.order_id = filtered_orders.id) as item_count
    from filtered_orders
    order by
      case
        when view_filter = 'active' and filtered_orders.status = 'pending' then 0
        when view_filter = 'active' and filtered_orders.status = 'confirmed' then 1
        else 0
      end,
      filtered_orders.created_at desc,
      filtered_orders.id desc
    limit limit_count offset offset_count
  )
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
      ) order by
        case
          when view_filter = 'active' and page.status = 'pending' then 0
          when view_filter = 'active' and page.status = 'confirmed' then 1
          else 0
        end,
        page.created_at desc,
        page.id desc)
      from page
    ), '[]'::jsonb),
    'totalCount', (select count(*) from filtered_orders),
    'counts', case when view_filter = 'active' then (
      select jsonb_build_object(
        'pending', count(*) filter (where orders.status = 'pending'),
        'confirmed', count(*) filter (where orders.status = 'confirmed')
      )
      from private.orders orders
      where orders.status in ('pending', 'confirmed')
        and (lower_bound is null or orders.created_at >= lower_bound)
        and (upper_bound is null or orders.created_at < upper_bound)
    ) else null end
  ) into result;

  return result;
end;
$$;

revoke all on function api.admin_list_orders(text, integer, integer, text, date, date)
  from public, anon, authenticated;
grant execute on function api.admin_list_orders(text, integer, integer, text, date, date)
  to authenticated;

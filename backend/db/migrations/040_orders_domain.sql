-- Ported from 20260901192551_orders_schema_and_domain.sql.
-- RLS directives were replaced by schema/grant isolation; runtime has no table privileges.
set role catalog_owner;
create or replace function private.is_valid_order_transition(
  current_status text,
  next_status text
)
returns boolean
language sql
immutable
strict
set search_path = ''
as $$
  select (current_status, next_status) in (
    ('pending', 'confirmed'),
    ('pending', 'cancelled'),
    ('confirmed', 'completed'),
    ('confirmed', 'cancelled')
  );
$$;

create or replace function private.calculate_order_selection_price_cents(
  sale_type text,
  price_cents bigint,
  weight_grams integer
)
returns bigint
language plpgsql
immutable
set search_path = ''
as $$
declare
  calculated_price numeric;
begin
  if sale_type is null or price_cents is null then
    raise exception using errcode = '22023', message = 'ORDER_PRICE_ARGUMENT_REQUIRED';
  end if;

  if price_cents < 0 then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_PRICE_CENTS';
  end if;

  if sale_type = 'unit' then
    if weight_grams is not null then
      raise exception using errcode = '22023', message = 'UNIT_WEIGHT_MUST_BE_NULL';
    end if;
    return price_cents;
  end if;

  if sale_type <> 'bulk' then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_SALE_TYPE';
  end if;

  if weight_grams is null or weight_grams < 50 or weight_grams % 50 <> 0 then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_BULK_WEIGHT';
  end if;

  calculated_price := round(price_cents::numeric * weight_grams::numeric / 1000);

  if calculated_price > 9223372036854775807::numeric then
    raise exception using errcode = '22003', message = 'ORDER_SELECTION_PRICE_OVERFLOW';
  end if;

  return calculated_price::bigint;
end;
$$;

create table private.orders (
  id bigint generated always as identity primary key,
  public_code uuid not null default gen_random_uuid(),
  idempotency_key uuid not null,
  request_hash text not null,
  status text not null default 'pending',
  customer_name text not null,
  customer_phone text not null,
  fulfillment_type text not null,
  delivery_street text null,
  delivery_number text null,
  delivery_neighborhood text null,
  delivery_complement text null,
  notes text null,
  total_cents bigint not null default 0,
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_public_code_unique unique (public_code),
  constraint orders_idempotency_key_unique unique (idempotency_key),
  constraint orders_request_hash_valid check (
    btrim(request_hash) <> '' and length(request_hash) <= 256
  ),
  constraint orders_status_valid check (
    status in ('pending', 'confirmed', 'cancelled', 'completed')
  ),
  constraint orders_customer_name_valid check (
    btrim(customer_name) <> '' and length(customer_name) <= 120
  ),
  constraint orders_customer_phone_valid check (
    length(btrim(customer_phone)) between 8 and 32
  ),
  constraint orders_fulfillment_type_valid check (
    fulfillment_type in ('pickup', 'delivery')
  ),
  constraint orders_delivery_street_valid check (
    delivery_street is null
    or (btrim(delivery_street) <> '' and length(delivery_street) <= 160)
  ),
  constraint orders_delivery_number_valid check (
    delivery_number is null
    or (btrim(delivery_number) <> '' and length(delivery_number) <= 32)
  ),
  constraint orders_delivery_neighborhood_valid check (
    delivery_neighborhood is null
    or (btrim(delivery_neighborhood) <> '' and length(delivery_neighborhood) <= 120)
  ),
  constraint orders_delivery_complement_valid check (
    delivery_complement is null
    or (btrim(delivery_complement) <> '' and length(delivery_complement) <= 160)
  ),
  constraint orders_fulfillment_address_compatible check (
    (
      fulfillment_type = 'pickup'
      and delivery_street is null
      and delivery_number is null
      and delivery_neighborhood is null
      and delivery_complement is null
    )
    or
    (
      fulfillment_type = 'delivery'
      and delivery_street is not null
      and delivery_number is not null
      and delivery_neighborhood is not null
    )
  ),
  constraint orders_notes_valid check (notes is null or length(notes) <= 500),
  constraint orders_total_cents_valid check (total_cents >= 0),
  constraint orders_version_valid check (version > 0)
);

create table private.order_items (
  id bigint generated always as identity primary key,
  order_id bigint not null references private.orders(id) on update restrict on delete cascade,
  product_id integer null references private.products(id) on update restrict on delete set null,
  product_name text not null,
  product_sku text not null,
  sale_type text not null,
  weight_grams integer null,
  quantity integer not null,
  selection_price_cents bigint not null,
  line_total_cents bigint not null,
  inventory_quantity integer not null,
  inventory_tracking_mode text null,
  created_at timestamptz not null default now(),
  constraint order_items_product_name_valid check (
    btrim(product_name) <> '' and length(product_name) <= 200
  ),
  constraint order_items_product_sku_valid check (
    btrim(product_sku) <> '' and length(product_sku) <= 64
  ),
  constraint order_items_sale_type_valid check (sale_type in ('bulk', 'unit')),
  constraint order_items_selection_compatible check (
    (
      sale_type = 'bulk'
      and weight_grams is not null
      and weight_grams >= 50
      and weight_grams % 50 = 0
    )
    or (sale_type = 'unit' and weight_grams is null)
  ),
  constraint order_items_quantity_valid check (quantity > 0),
  constraint order_items_selection_price_valid check (selection_price_cents >= 0),
  constraint order_items_line_total_valid check (
    line_total_cents >= 0
    and line_total_cents::numeric = selection_price_cents::numeric * quantity::numeric
  ),
  constraint order_items_inventory_quantity_valid check (
    inventory_quantity > 0
    and inventory_quantity::bigint = case sale_type
      when 'bulk' then weight_grams::bigint * quantity::bigint
      else quantity::bigint
    end
  ),
  constraint order_items_inventory_tracking_mode_valid check (
    inventory_tracking_mode is null
    or inventory_tracking_mode in ('tracked', 'untracked')
  )
);

create index orders_status_created_at_idx
  on private.orders (status, created_at desc);
create index orders_created_at_idx
  on private.orders (created_at desc);
create index order_items_order_id_idx
  on private.order_items (order_id);
create index order_items_product_id_idx
  on private.order_items (product_id)
  where product_id is not null;

create or replace function private.order_audit_json(row_data private.orders)
returns jsonb
language sql
stable
strict
set search_path = ''
as $$
  select jsonb_build_object(
    'id', row_data.id,
    'publicCode', row_data.public_code,
    'status', row_data.status,
    'totalCents', row_data.total_cents,
    'fulfillmentType', row_data.fulfillment_type,
    'version', row_data.version
  );
$$;


revoke all on table private.orders from public, catalog_runtime_api, catalog_test;
revoke all on table private.order_items from public, catalog_runtime_api, catalog_test;
revoke all on sequence private.orders_id_seq from public, catalog_runtime_api, catalog_test;
revoke all on sequence private.order_items_id_seq from public, catalog_runtime_api, catalog_test;
revoke all on function private.is_valid_order_transition(text, text)
  from public, catalog_runtime_api, catalog_test;
revoke all on function private.calculate_order_selection_price_cents(text, bigint, integer)
  from public, catalog_runtime_api, catalog_test;
revoke all on function private.order_audit_json(private.orders)
  from public, catalog_runtime_api, catalog_test;


reset role;


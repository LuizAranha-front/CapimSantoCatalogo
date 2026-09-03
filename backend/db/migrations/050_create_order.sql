-- Ported from:
-- 20260901193724_create_public_order_rpc.sql
-- 20260901220105_harden_brazilian_customer_phone.sql
-- 20260901222800_harden_phone_quality_and_review.sql
set role catalog_owner;
-- Public response is generated from persisted snapshots so first-create and replay
-- return exactly the same contract.
create or replace function private.public_order_result(order_row private.orders)
returns jsonb
language sql
stable
strict
set search_path = ''
as $$
  select jsonb_build_object(
    'orderCode', order_row.public_code,
    'status', order_row.status,
    'totalCents', order_row.total_cents,
    'fulfillmentType', order_row.fulfillment_type,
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
          'productId', item.product_id,
          'productName', item.product_name,
          'saleType', item.sale_type,
          'weightGrams', item.weight_grams,
          'quantity', item.quantity,
          'selectionPriceCents', item.selection_price_cents,
          'lineTotalCents', item.line_total_cents
        ))
        order by item.id
      )
      from private.order_items item
      where item.order_id = order_row.id
    ), '[]'::jsonb)
  );
$$;

create or replace function api.create_order(payload jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  -- Technical abuse/overflow limits, not commercial purchase limits.
  max_distinct_items constant integer := 50;
  max_quantity constant integer := 1000000;
  max_safe_total constant bigint := 9007199254740991;
  customer_data jsonb;
  fulfillment_data jsonb;
  raw_items jsonb;
  canonical_items jsonb;
  canonical_request jsonb;
  request_key uuid;
  request_hash_value text;
  customer_name_value text;
  customer_phone_value text;
  fulfillment_type_value text;
  street_value text;
  number_value text;
  neighborhood_value text;
  complement_value text;
  notes_value text;
  existing_order private.orders;
  new_order private.orders;
  product_row private.products;
  inventory_row private.inventory;
  item_data jsonb;
  product_id_value integer;
  sale_type_value text;
  weight_value integer;
  quantity_value integer;
  demand_value bigint;
  selection_price_value bigint;
  line_total_value numeric;
  total_value numeric := 0;
  item_count integer := 0;
begin
  perform private.reject_unknown_keys(
    payload,
    array['idempotencyKey', 'customer', 'fulfillment', 'items', 'notes']
  );

  if not (payload ?& array['idempotencyKey', 'customer', 'fulfillment', 'items']) then
    raise exception using errcode = '22023', message = 'INVALID_PAYLOAD';
  end if;

  if jsonb_typeof(payload->'idempotencyKey') <> 'string' then
    raise exception using errcode = '22023', message = 'INVALID_PAYLOAD';
  end if;
  begin
    request_key := (payload->>'idempotencyKey')::uuid;
  exception when invalid_text_representation then
    raise exception using errcode = '22023', message = 'INVALID_PAYLOAD';
  end;

  customer_data := payload->'customer';
  perform private.reject_unknown_keys(customer_data, array['name', 'phone']);
  if not (customer_data ?& array['name', 'phone'])
     or jsonb_typeof(customer_data->'name') <> 'string'
     or jsonb_typeof(customer_data->'phone') <> 'string' then
    raise exception using errcode = '22023', message = 'INVALID_CUSTOMER';
  end if;
  customer_name_value := btrim(customer_data->>'name');
  customer_phone_value := btrim(customer_data->>'phone');
  if customer_name_value = '' or length(customer_name_value) > 120
     or length(customer_phone_value) not between 8 and 32 then
    raise exception using errcode = '22023', message = 'INVALID_CUSTOMER';
  end if;

  fulfillment_data := payload->'fulfillment';
  if jsonb_typeof(fulfillment_data) <> 'object'
     or jsonb_typeof(fulfillment_data->'type') <> 'string' then
    raise exception using errcode = '22023', message = 'INVALID_FULFILLMENT';
  end if;
  fulfillment_type_value := fulfillment_data->>'type';
  if fulfillment_type_value = 'pickup' then
    perform private.reject_unknown_keys(fulfillment_data, array['type']);
  elsif fulfillment_type_value = 'delivery' then
    perform private.reject_unknown_keys(
      fulfillment_data,
      array['type', 'street', 'number', 'neighborhood', 'complement']
    );
    if not (fulfillment_data ?& array['street', 'number', 'neighborhood'])
       or jsonb_typeof(fulfillment_data->'street') <> 'string'
       or jsonb_typeof(fulfillment_data->'number') <> 'string'
       or jsonb_typeof(fulfillment_data->'neighborhood') <> 'string'
       or (fulfillment_data ? 'complement'
           and fulfillment_data->'complement' <> 'null'::jsonb
           and jsonb_typeof(fulfillment_data->'complement') <> 'string') then
      raise exception using errcode = '22023', message = 'INVALID_FULFILLMENT';
    end if;
    street_value := btrim(fulfillment_data->>'street');
    number_value := btrim(fulfillment_data->>'number');
    neighborhood_value := btrim(fulfillment_data->>'neighborhood');
    complement_value := nullif(btrim(fulfillment_data->>'complement'), '');
    if street_value = '' or length(street_value) > 160
       or number_value = '' or length(number_value) > 32
       or neighborhood_value = '' or length(neighborhood_value) > 120
       or length(complement_value) > 160 then
      raise exception using errcode = '22023', message = 'INVALID_FULFILLMENT';
    end if;
  else
    raise exception using errcode = '22023', message = 'INVALID_FULFILLMENT';
  end if;

  if payload ? 'notes' and payload->'notes' <> 'null'::jsonb
     and jsonb_typeof(payload->'notes') <> 'string' then
    raise exception using errcode = '22023', message = 'INVALID_PAYLOAD';
  end if;
  notes_value := nullif(btrim(payload->>'notes'), '');
  if length(notes_value) > 500 then
    raise exception using errcode = '22023', message = 'INVALID_PAYLOAD';
  end if;

  raw_items := payload->'items';
  if jsonb_typeof(raw_items) <> 'array' or jsonb_array_length(raw_items) = 0 then
    raise exception using errcode = '22023', message = 'INVALID_ITEM';
  end if;
  if jsonb_array_length(raw_items) > max_distinct_items then
    raise exception using errcode = '22023', message = 'ORDER_LIMIT_EXCEEDED';
  end if;

  for item_data in select value from jsonb_array_elements(raw_items)
  loop
    perform private.reject_unknown_keys(
      item_data,
      array['productId', 'saleType', 'weightGrams', 'quantity']
    );
    if not (item_data ?& array['productId', 'saleType', 'quantity'])
       or jsonb_typeof(item_data->'productId') <> 'number'
       or jsonb_typeof(item_data->'saleType') <> 'string'
       or jsonb_typeof(item_data->'quantity') <> 'number'
       or (item_data ? 'weightGrams' and jsonb_typeof(item_data->'weightGrams') <> 'number')
       or (item_data->>'productId')::numeric <> trunc((item_data->>'productId')::numeric)
       or (item_data->>'quantity')::numeric <> trunc((item_data->>'quantity')::numeric)
       or (item_data ? 'weightGrams'
           and (item_data->>'weightGrams')::numeric <> trunc((item_data->>'weightGrams')::numeric)) then
      raise exception using errcode = '22023', message = 'INVALID_ITEM';
    end if;
    if (item_data->>'productId')::numeric not between 1 and 2147483647
       or (item_data->>'quantity')::numeric not between 1 and max_quantity then
      raise exception using errcode = '22023', message = 'ORDER_LIMIT_EXCEEDED';
    end if;
    sale_type_value := item_data->>'saleType';
    if sale_type_value = 'unit' and item_data ? 'weightGrams'
       or sale_type_value = 'bulk' and not (item_data ? 'weightGrams')
       or sale_type_value not in ('bulk', 'unit') then
      raise exception using errcode = '22023', message = 'INVALID_ITEM';
    end if;
    if sale_type_value = 'bulk'
       and ((item_data->>'weightGrams')::numeric not between 50 and 2147483647
            or (item_data->>'weightGrams')::numeric % 50 <> 0) then
      raise exception using errcode = '22023', message = 'INVALID_ITEM';
    end if;
  end loop;

  -- Equivalent selections are consolidated while the first occurrence order is
  -- preserved. Item order remains material to presentation and therefore to the hash.
  select jsonb_agg(
    jsonb_strip_nulls(jsonb_build_object(
      'productId', grouped.product_id,
      'saleType', grouped.sale_type,
      'weightGrams', grouped.weight_grams,
      'quantity', grouped.quantity
    ))
    order by grouped.first_ordinal
  )
  into canonical_items
  from (
    select
      (value->>'productId')::integer as product_id,
      value->>'saleType' as sale_type,
      case when value->>'saleType' = 'bulk' then (value->>'weightGrams')::integer end as weight_grams,
      sum((value->>'quantity')::numeric) as quantity,
      min(ordinality) as first_ordinal
    from jsonb_array_elements(raw_items) with ordinality
    group by 1, 2, 3
  ) grouped;

  if jsonb_array_length(canonical_items) > max_distinct_items
     or exists (
       select 1 from jsonb_array_elements(canonical_items) value
       where (value->>'quantity')::numeric > max_quantity
     ) then
    raise exception using errcode = '22023', message = 'ORDER_LIMIT_EXCEEDED';
  end if;

  canonical_request := jsonb_build_object(
    'customer', jsonb_build_object('name', customer_name_value, 'phone', customer_phone_value),
    'fulfillment', case fulfillment_type_value
      when 'pickup' then jsonb_build_object('type', 'pickup')
      else jsonb_strip_nulls(jsonb_build_object(
        'type', 'delivery', 'street', street_value, 'number', number_value,
        'neighborhood', neighborhood_value, 'complement', complement_value
      ))
    end,
    'items', canonical_items,
    'notes', notes_value
  );
  request_hash_value := encode(
    extensions.digest(convert_to(canonical_request::text, 'UTF8'), 'sha256'),
    'hex'
  );

  -- UUID-derived transaction lock serializes concurrent requests for one key.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(request_key::text, 0)
  );
  select * into existing_order
  from private.orders
  where idempotency_key = request_key;
  if found then
    if existing_order.request_hash <> request_hash_value then
      raise exception using errcode = '22023', message = 'IDEMPOTENCY_KEY_REUSED';
    end if;
    return private.public_order_result(existing_order);
  end if;

  for item_data in select value from jsonb_array_elements(canonical_items)
  loop
    product_id_value := (item_data->>'productId')::integer;
    sale_type_value := item_data->>'saleType';
    weight_value := case when sale_type_value = 'bulk' then (item_data->>'weightGrams')::integer end;
    quantity_value := (item_data->>'quantity')::integer;

    select * into product_row
    from private.products
    where id = product_id_value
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
    if product_row.sale_type <> sale_type_value then
      raise exception using errcode = 'P0001', message = 'SALE_TYPE_MISMATCH';
    end if;

    select * into inventory_row
    from private.inventory
    where product_id = product_id_value
    for share;
    if not found
       or inventory_row.tracking_mode not in ('tracked', 'untracked')
       or inventory_row.tracking_mode = 'tracked' and inventory_row.available_quantity is null
       or inventory_row.tracking_mode = 'untracked' and inventory_row.available_quantity is not null then
      raise exception using errcode = 'P0001', message = 'INVALID_INVENTORY';
    end if;

    demand_value := case sale_type_value
      when 'bulk' then weight_value::bigint * quantity_value::bigint
      else quantity_value::bigint
    end;
    if demand_value > 2147483647 then
      raise exception using errcode = '22023', message = 'ORDER_LIMIT_EXCEEDED';
    end if;
    if inventory_row.tracking_mode = 'tracked'
       and inventory_row.available_quantity::bigint < demand_value then
      raise exception using errcode = 'P0001', message = 'INSUFFICIENT_STOCK';
    end if;

    selection_price_value := private.calculate_order_selection_price_cents(
      sale_type_value, product_row.price_cents, weight_value
    );
    line_total_value := selection_price_value::numeric * quantity_value::numeric;
    if line_total_value > max_safe_total then
      raise exception using errcode = '22023', message = 'ORDER_LIMIT_EXCEEDED';
    end if;
    total_value := total_value + line_total_value;
    if total_value > max_safe_total then
      raise exception using errcode = '22023', message = 'ORDER_LIMIT_EXCEEDED';
    end if;
  end loop;

  insert into private.orders(
    idempotency_key, request_hash, status,
    customer_name, customer_phone, fulfillment_type,
    delivery_street, delivery_number, delivery_neighborhood, delivery_complement,
    notes, total_cents, version
  ) values (
    request_key, request_hash_value, 'pending',
    customer_name_value, customer_phone_value, fulfillment_type_value,
    street_value, number_value, neighborhood_value, complement_value,
    notes_value, total_value::bigint, 1
  ) returning * into new_order;

  for item_data in select value from jsonb_array_elements(canonical_items)
  loop
    product_id_value := (item_data->>'productId')::integer;
    sale_type_value := item_data->>'saleType';
    weight_value := case when sale_type_value = 'bulk' then (item_data->>'weightGrams')::integer end;
    quantity_value := (item_data->>'quantity')::integer;
    select * into strict product_row from private.products where id = product_id_value;
    selection_price_value := private.calculate_order_selection_price_cents(
      sale_type_value, product_row.price_cents, weight_value
    );
    demand_value := case sale_type_value
      when 'bulk' then weight_value::bigint * quantity_value::bigint
      else quantity_value::bigint
    end;
    insert into private.order_items(
      order_id, product_id, product_name, product_sku, sale_type, weight_grams,
      quantity, selection_price_cents, line_total_cents, inventory_quantity,
      inventory_tracking_mode
    ) values (
      new_order.id, product_row.id, product_row.name, product_row.sku,
      sale_type_value, weight_value, quantity_value, selection_price_value,
      selection_price_value * quantity_value::bigint, demand_value::integer, null
    );
  end loop;

  select count(*) into item_count
  from private.order_items
  where order_id = new_order.id;
  insert into private.audit_log(action, entity_type, entity_id, after_data)
  values (
    'order.create', 'order', new_order.id::text,
    private.order_audit_json(new_order) || jsonb_build_object('itemCount', item_count)
  );

  return private.public_order_result(new_order);
end;
$$;

revoke all on function private.public_order_result(private.orders)
  from public, catalog_runtime_api, catalog_test;
revoke all on function api.create_order(jsonb) from public;
grant execute on function api.create_order(jsonb) to catalog_runtime_api;


create or replace function private.normalize_brazilian_phone(phone text)
returns text
language plpgsql
immutable
strict
security invoker
set search_path = ''
as $$
declare
  presented_phone text := pg_catalog.btrim(phone);
  national_phone text;
begin
  if presented_phone ~ '^\+55[0-9 ()-]+$' then
    presented_phone := pg_catalog.substr(presented_phone, 4);
  elsif presented_phone !~ '^[0-9 ()-]+$' then
    raise exception using errcode = '22023', message = 'INVALID_CUSTOMER';
  end if;

  national_phone := pg_catalog.regexp_replace(presented_phone, '[ ()-]', '', 'g');

  if national_phone !~ '^[1-9][0-9](9[0-9]{8}|[2-5][0-9]{7})$' then
    raise exception using errcode = '22023', message = 'INVALID_CUSTOMER';
  end if;

  return national_phone;
end;
$$;

revoke all on function private.normalize_brazilian_phone(text) from public, catalog_runtime_api, catalog_test;

alter function api.create_order(jsonb) set schema private;
alter function private.create_order(jsonb) rename to create_order_canonical;
revoke all on function private.create_order_canonical(jsonb) from public, catalog_runtime_api, catalog_test;

create or replace function api.create_order(payload jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  canonical_payload jsonb := payload;
  canonical_phone text;
begin
  if pg_catalog.jsonb_typeof(payload->'customer'->'phone') = 'string' then
    canonical_phone := private.normalize_brazilian_phone(payload->'customer'->>'phone');
    canonical_payload := pg_catalog.jsonb_set(
      payload,
      array['customer', 'phone'],
      pg_catalog.to_jsonb(canonical_phone),
      false
    );
  end if;

  return private.create_order_canonical(canonical_payload);
end;
$$;

revoke all on function api.create_order(jsonb) from public;
grant execute on function api.create_order(jsonb) to catalog_runtime_api;

comment on function private.normalize_brazilian_phone(text) is
  'Validates Brazilian DDD plus mobile/landline structure and returns national digits.';
comment on function private.create_order_canonical(jsonb) is
  'Internal canonical create_order implementation; callable only through api.create_order.';
comment on function api.create_order(jsonb) is
  'Creates an idempotent guest order after canonicalizing the Brazilian customer phone.';


create or replace function private.normalize_brazilian_phone(phone text)
returns text
language plpgsql
immutable
strict
security invoker
set search_path = ''
as $$
declare
  valid_ddds constant text[] := array[
    '11','12','13','14','15','16','17','18','19',
    '21','22','24','27','28',
    '31','32','33','34','35','37','38',
    '41','42','43','44','45','46','47','48','49',
    '51','53','54','55',
    '61','62','63','64','65','66','67','68','69',
    '71','73','74','75','77','79',
    '81','82','83','84','85','86','87','88','89',
    '91','92','93','94','95','96','97','98','99'
  ];
  presented_phone text := pg_catalog.btrim(phone);
  national_phone text;
  ddd text;
  subscriber text;
begin
  if presented_phone ~ '^\+55[0-9 ()-]+$' then
    presented_phone := pg_catalog.substr(presented_phone, 4);
  elsif presented_phone !~ '^[0-9 ()-]+$' then
    raise exception using errcode = '22023', message = 'INVALID_CUSTOMER';
  end if;

  national_phone := pg_catalog.regexp_replace(presented_phone, '[ ()-]', '', 'g');
  ddd := pg_catalog.substr(national_phone, 1, 2);
  subscriber := pg_catalog.substr(national_phone, 3);

  if national_phone !~ '^[0-9]{2}(9[0-9]{8}|[2-5][0-9]{7})$'
     or not (ddd = any(valid_ddds))
     or subscriber ~ '^([0-9])\1+$' then
    raise exception using errcode = '22023', message = 'INVALID_CUSTOMER';
  end if;

  return national_phone;
end;
$$;

revoke all on function private.normalize_brazilian_phone(text) from public, catalog_runtime_api, catalog_test;

comment on function private.normalize_brazilian_phone(text) is
  'Validates plausible Brazilian DDD and subscriber structure. It does not prove existence, reachability, ownership, or WhatsApp availability.';


reset role;


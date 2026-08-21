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

create or replace function api.admin_create_category(name text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor uuid; normalized text; new_row private.categories; next_order integer;
begin
  actor := private.require_admin_aal2();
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

create or replace function api.admin_create_product(payload jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor uuid; new_id integer; sale text; new_product private.products; new_inventory private.inventory;
begin
  actor := private.require_admin_aal2();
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

create or replace function api.admin_update_product(product_id integer, expected_version bigint, patch jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor uuid; old_row private.products; new_row private.products; inv private.inventory; new_sale text;
begin
  actor := private.require_admin_aal2();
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

create or replace function api.admin_change_product_lifecycle(product_id integer, expected_version bigint, action text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor uuid; old_row private.products; new_row private.products; inv private.inventory; target text;
begin
  actor := private.require_admin_aal2();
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

create or replace function api.admin_update_inventory(product_id integer, expected_version bigint, tracking_mode text, available_quantity integer)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor uuid; product_row private.products; old_row private.inventory; new_row private.inventory;
begin
  actor:=private.require_admin_aal2();
  select * into product_row from private.products where id=product_id;
  if not found then raise exception using errcode='23503', message='PRODUCT_NOT_FOUND'; end if;
  select * into old_row from private.inventory where inventory.product_id=admin_update_inventory.product_id;
  if not found or old_row.version<>expected_version then raise exception using errcode='40001', message='STALE_INVENTORY_VERSION'; end if;
  update private.inventory set tracking_mode=admin_update_inventory.tracking_mode,
    available_quantity=admin_update_inventory.available_quantity, version=version+1, updated_at=now()
  where inventory.product_id=admin_update_inventory.product_id and version=expected_version returning * into new_row;
  insert into private.audit_log(actor_user_id,action,entity_type,entity_id,before_data,after_data)
  values(actor,'inventory.update','inventory',new_row.product_id::text,private.inventory_audit_json(old_row),private.inventory_audit_json(new_row));
  return private.product_result(product_row,new_row)->'inventory';
end;
$$;

revoke all on function api.admin_create_category(text) from public;
revoke all on function api.admin_create_product(jsonb) from public;
revoke all on function api.admin_update_product(integer,bigint,jsonb) from public;
revoke all on function api.admin_change_product_lifecycle(integer,bigint,text) from public;
revoke all on function api.admin_update_inventory(integer,bigint,text,integer) from public;
grant execute on function api.admin_create_category(text) to authenticated;
grant execute on function api.admin_create_product(jsonb) to authenticated;
grant execute on function api.admin_update_product(integer,bigint,jsonb) to authenticated;
grant execute on function api.admin_change_product_lifecycle(integer,bigint,text) to authenticated;
grant execute on function api.admin_update_inventory(integer,bigint,text,integer) to authenticated;

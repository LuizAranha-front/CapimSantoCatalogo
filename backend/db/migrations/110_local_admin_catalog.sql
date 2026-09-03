-- LOCAL-4 only: session-derived administrative catalog entry points.
set role catalog_owner;

create or replace function private.local4_require_actor(p_actor uuid)
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from private.local_admin_identities identity
    where identity.id=p_actor and identity.is_active and identity.role='admin'
  ) then raise exception using errcode='42501', message='ACTIVE_ADMIN_REQUIRED'; end if;
end;
$$;

create or replace function private.local4_audit_actor()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare configured text;
begin
  if new.actor_user_id is null then
    configured := current_setting('app.local4_actor', true);
    if configured is not null and configured <> '' then new.actor_user_id := configured::uuid; end if;
  end if;
  return new;
end;
$$;
create trigger local4_audit_actor before insert on private.audit_log
for each row execute function private.local4_audit_actor();

create or replace function private.local4_product_result(p private.products, i private.inventory)
returns jsonb language sql stable strict set search_path=''
as $$ select jsonb_build_object(
  'product', jsonb_build_object(
    'id',p.id,'sku',p.sku,'slug',p.slug,'name',p.name,'categoryId',p.category_id,
    'status',p.status,'isAvailable',p.is_available,'isFeatured',p.is_featured,
    'saleType',p.sale_type,'pricePolicy',jsonb_build_object('mode',p.price_mode,'priceCents',p.price_cents,'currency',p.currency),
    'bulkConfig',null,'unitConfig',null,'imagePrimary',p.image_primary,
    'shortDescription',p.short_description,'description',p.description,'usageSuggestion',p.usage_suggestion,
    'properties',p.properties,'cautions',p.cautions,'ingredients',p.ingredients,
    'glutenStatement',p.gluten_statement,'sortOrder',p.sort_order,'version',p.version,
    'createdAt',p.created_at,'updatedAt',p.updated_at),
  'inventory',jsonb_build_object(
    'productId',i.product_id,'trackingMode',i.tracking_mode,'availableQuantity',i.available_quantity,
    'stockUnit',case p.sale_type when 'bulk' then 'gram' else 'unit' end,
    'version',i.version,'updatedAt',i.updated_at)); $$;

create or replace function api.local4_admin_catalog(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare categories jsonb; products jsonb;
begin
  perform private.local4_require_actor(p_actor);
  if exists(select 1 from private.products p where (select count(*) from private.inventory i where i.product_id=p.id)<>1)
    then raise exception using errcode='P0001',message='INVENTORY_INTEGRITY_ERROR'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'sortOrder',c.sort_order,'version',c.version,'createdAt',c.created_at,'updatedAt',c.updated_at) order by c.sort_order,c.id),'[]') into categories from private.categories c;
  select coalesce(jsonb_agg(private.local4_product_result(p,i) order by p.sort_order nulls last,p.name,p.id),'[]') into products from private.products p join private.inventory i on i.product_id=p.id;
  return jsonb_build_object('categories',categories,'products',products);
end;
$$;

create or replace function api.local4_admin_create_category(p_actor uuid,p_name text)
returns jsonb language plpgsql security definer set search_path=''
as $$ begin
  perform private.local4_require_actor(p_actor); perform set_config('app.local4_actor',p_actor::text,true);
  return private.local1_create_category(p_name);
end $$;
create or replace function api.local4_admin_create_product(p_actor uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$ begin
  perform private.local4_require_actor(p_actor); perform set_config('app.local4_actor',p_actor::text,true);
  return private.local1_create_product(p_payload);
end $$;
create or replace function api.local4_admin_update_product(p_actor uuid,p_product_id integer,p_expected_version bigint,p_patch jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$ begin
  perform private.local4_require_actor(p_actor); perform set_config('app.local4_actor',p_actor::text,true);
  return private.local1_update_product(p_product_id,p_expected_version,p_patch);
end $$;
create or replace function api.local4_admin_change_product_lifecycle(p_actor uuid,p_product_id integer,p_expected_version bigint,p_action text)
returns jsonb language plpgsql security definer set search_path=''
as $$ begin
  perform private.local4_require_actor(p_actor); perform set_config('app.local4_actor',p_actor::text,true);
  return private.local1_change_product_lifecycle(p_product_id,p_expected_version,p_action);
end $$;
create or replace function api.local4_admin_update_inventory(p_actor uuid,p_product_id integer,p_expected_version bigint,p_tracking_mode text,p_available_quantity integer)
returns jsonb language plpgsql security definer set search_path=''
as $$ begin
  perform private.local4_require_actor(p_actor); perform set_config('app.local4_actor',p_actor::text,true);
  return private.local1_update_inventory(p_product_id,p_expected_version,p_tracking_mode,p_available_quantity);
end $$;

create or replace function api.local_admin_session_denial(p_token_hash bytea)
returns text language sql stable security definer set search_path=''
as $$ select case when exists(
  select 1 from private.local_admin_sessions s join private.local_admin_identities i on i.id=s.admin_id
  where s.token_hash=p_token_hash and s.revoked_at is null and s.expires_at>now() and s.idle_expires_at>now() and not i.is_active
) then 'ACTIVE_ADMIN_REQUIRED' else 'AUTH_REQUIRED' end $$;

revoke all on function private.local4_require_actor(uuid),private.local4_product_result(private.products,private.inventory),private.local4_audit_actor() from public;
revoke execute on function api.local4_admin_catalog(uuid),api.local4_admin_create_category(uuid,text),api.local4_admin_create_product(uuid,jsonb),api.local4_admin_update_product(uuid,integer,bigint,jsonb),api.local4_admin_change_product_lifecycle(uuid,integer,bigint,text),api.local4_admin_update_inventory(uuid,integer,bigint,text,integer),api.local_admin_session_denial(bytea) from public,catalog_test;
grant execute on function api.local4_admin_catalog(uuid),api.local4_admin_create_category(uuid,text),api.local4_admin_create_product(uuid,jsonb),api.local4_admin_update_product(uuid,integer,bigint,jsonb),api.local4_admin_change_product_lifecycle(uuid,integer,bigint,text),api.local4_admin_update_inventory(uuid,integer,bigint,text,integer),api.local_admin_session_denial(bytea) to catalog_runtime_api;
reset role;

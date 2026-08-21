create or replace function api.list_public_categories()
returns table(id text, name text)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.name from private.categories c
  order by c.sort_order, c.id;
$$;

create or replace function api.list_public_products()
returns setof jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'slug', p.slug, 'name', p.name,
    'category', jsonb_build_object('id', c.id, 'name', c.name),
    'isAvailable', p.is_available, 'isFeatured', p.is_featured,
    'saleType', p.sale_type,
    'pricePolicy', jsonb_build_object('mode', p.price_mode, 'priceCents', p.price_cents, 'currency', p.currency),
    'imagePrimary', p.image_primary, 'shortDescription', p.short_description,
    'description', p.description, 'usageSuggestion', p.usage_suggestion,
    'properties', p.properties, 'cautions', p.cautions, 'sortOrder', p.sort_order,
    'ingredients', p.ingredients, 'glutenStatement', p.gluten_statement,
    'availabilityStatus', case when p.is_available and
      (i.tracking_mode='untracked' or i.available_quantity>0) then 'available' else 'unavailable' end
  )
  from private.products p
  join private.categories c on c.id=p.category_id
  join private.inventory i on i.product_id=p.id
  where p.status='active'
  order by p.sort_order nulls last, p.name, p.id;
$$;

revoke all on function api.list_public_categories() from public;
revoke all on function api.list_public_products() from public;
grant execute on function api.list_public_categories() to anon, authenticated;
grant execute on function api.list_public_products() to anon, authenticated;

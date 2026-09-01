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

revoke all on function private.normalize_brazilian_phone(text) from public, anon, authenticated;

alter function api.create_order(jsonb) set schema private;
alter function private.create_order(jsonb) rename to create_order_canonical;
revoke all on function private.create_order_canonical(jsonb) from public, anon, authenticated;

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
grant execute on function api.create_order(jsonb) to anon, authenticated;

comment on function private.normalize_brazilian_phone(text) is
  'Validates Brazilian DDD plus mobile/landline structure and returns national digits.';
comment on function private.create_order_canonical(jsonb) is
  'Internal canonical create_order implementation; callable only through api.create_order.';
comment on function api.create_order(jsonb) is
  'Creates an idempotent guest order after canonicalizing the Brazilian customer phone.';

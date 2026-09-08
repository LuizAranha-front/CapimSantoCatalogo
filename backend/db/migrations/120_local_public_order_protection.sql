-- LOCAL-5 experimental public-order abuse boundary. Supabase migrations are unchanged.
set role catalog_owner;

create table private.local_order_rate_limits (
  bucket_type text not null check (bucket_type in ('global', 'phone')),
  bucket_key bytea not null,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (bucket_type, bucket_key, window_started_at)
);

revoke all on table private.local_order_rate_limits from public, catalog_runtime_api, catalog_test;

create or replace function api.local5_canonical_phone(phone text)
returns text
language sql
immutable
strict
security definer
set search_path = ''
as $$ select private.normalize_brazilian_phone(phone) $$;

create or replace function api.local5_create_order(
  payload jsonb,
  phone_bucket bytea,
  global_limit integer,
  phone_limit integer,
  window_seconds integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  request_key uuid;
  existing boolean;
  window_start timestamptz;
  global_count integer;
  phone_count integer;
  order_result jsonb;
begin
  if phone_bucket is null or pg_catalog.length(phone_bucket) <> 32
     or global_limit < 1 or phone_limit < 1
     or window_seconds not between 10 and 86400 then
    raise exception using errcode = '22023', message = 'INVALID_ABUSE_CONFIGURATION';
  end if;

  begin
    request_key := (payload->>'idempotencyKey')::uuid;
  exception when others then
    raise exception using errcode = '22023', message = 'INVALID_PAYLOAD';
  end;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(request_key::text, 0));
  select true into existing from private.orders where idempotency_key = request_key;

  -- The canonical function performs the authoritative material-hash comparison.
  -- Existing same-key requests replay before quota; changed material is rejected there.
  if existing then
    order_result := api.create_order(payload);
    return pg_catalog.jsonb_build_object('rateLimited', false, 'replay', true, 'order', order_result);
  end if;

  window_start := pg_catalog.to_timestamp(
    pg_catalog.floor(extract(epoch from pg_catalog.clock_timestamp()) / window_seconds) * window_seconds
  );

  insert into private.local_order_rate_limits(bucket_type, bucket_key, window_started_at, request_count)
  values ('global', decode(repeat('00', 32), 'hex'), window_start, 1)
  on conflict (bucket_type, bucket_key, window_started_at) do update
    set request_count = private.local_order_rate_limits.request_count + 1,
        updated_at = pg_catalog.clock_timestamp()
  returning request_count into global_count;

  insert into private.local_order_rate_limits(bucket_type, bucket_key, window_started_at, request_count)
  values ('phone', phone_bucket, window_start, 1)
  on conflict (bucket_type, bucket_key, window_started_at) do update
    set request_count = private.local_order_rate_limits.request_count + 1,
        updated_at = pg_catalog.clock_timestamp()
  returning request_count into phone_count;

  -- Returning (not raising) is intentional: blocked counters must commit.
  if global_count > global_limit or phone_count > phone_limit then
    return pg_catalog.jsonb_build_object(
      'rateLimited', true,
      'globalLimited', global_count > global_limit,
      'phoneLimited', phone_count > phone_limit
    );
  end if;

  order_result := api.create_order(payload);
  return pg_catalog.jsonb_build_object('rateLimited', false, 'replay', false, 'order', order_result);
end;
$$;

create or replace function api.local5_order_rate_limit_cleanup(retention_seconds integer default 172800)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare deleted_count bigint;
begin
  if retention_seconds < 60 then
    raise exception using errcode = '22023', message = 'INVALID_RETENTION';
  end if;
  delete from private.local_order_rate_limits
  where window_started_at < pg_catalog.clock_timestamp() - pg_catalog.make_interval(secs => retention_seconds);
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function api.create_order(jsonb) from catalog_runtime_api;
revoke all on function api.local5_canonical_phone(text) from public, catalog_test;
revoke all on function api.local5_create_order(jsonb, bytea, integer, integer, integer) from public, catalog_test;
revoke all on function api.local5_order_rate_limit_cleanup(integer) from public, catalog_runtime_api, catalog_test;
grant execute on function api.local5_canonical_phone(text) to catalog_runtime_api;
grant execute on function api.local5_create_order(jsonb, bytea, integer, integer, integer) to catalog_runtime_api;
reset role;

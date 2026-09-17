-- PRE-PROD-1: persistent, atomic administrative-login abuse protection.
set role catalog_owner;

create table private.local_admin_login_rate_limits (
  bucket_type text not null check (bucket_type in ('global', 'identifier')),
  bucket_key bytea not null check (pg_catalog.octet_length(bucket_key) = 32),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0),
  primary key (bucket_type, bucket_key)
);

create or replace function api.preprod1_admin_login_rate_limit_take(
  p_identifier_bucket bytea,
  p_global_limit integer,
  p_identifier_limit integer,
  p_window_seconds integer
) returns boolean
language plpgsql volatile security definer set search_path=''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_count integer;
begin
  if p_identifier_bucket is null or pg_catalog.octet_length(p_identifier_bucket) <> 32
    or p_global_limit is null or p_global_limit < 1
    or p_identifier_limit is null or p_identifier_limit < 1
    or p_window_seconds is null or p_window_seconds < 1
  then
    raise exception using errcode='22023', message='INVALID_LOGIN_RATE_LIMIT_INPUT';
  end if;

  insert into private.local_admin_login_rate_limits
    (bucket_type, bucket_key, window_started_at, request_count)
  values ('global', pg_catalog.decode(pg_catalog.repeat('00', 32), 'hex'), v_now, 1)
  on conflict (bucket_type, bucket_key) do update set
    window_started_at = case
      when private.local_admin_login_rate_limits.window_started_at
        + pg_catalog.make_interval(secs => p_window_seconds) <= v_now then v_now
      else private.local_admin_login_rate_limits.window_started_at
    end,
    request_count = case
      when private.local_admin_login_rate_limits.window_started_at
        + pg_catalog.make_interval(secs => p_window_seconds) <= v_now then 1
      else private.local_admin_login_rate_limits.request_count + 1
    end
  returning request_count into v_count;

  if v_count > p_global_limit then return false; end if;

  insert into private.local_admin_login_rate_limits
    (bucket_type, bucket_key, window_started_at, request_count)
  values ('identifier', p_identifier_bucket, v_now, 1)
  on conflict (bucket_type, bucket_key) do update set
    window_started_at = case
      when private.local_admin_login_rate_limits.window_started_at
        + pg_catalog.make_interval(secs => p_window_seconds) <= v_now then v_now
      else private.local_admin_login_rate_limits.window_started_at
    end,
    request_count = case
      when private.local_admin_login_rate_limits.window_started_at
        + pg_catalog.make_interval(secs => p_window_seconds) <= v_now then 1
      else private.local_admin_login_rate_limits.request_count + 1
    end
  returning request_count into v_count;

  return v_count <= p_identifier_limit;
end $$;

revoke all on table private.local_admin_login_rate_limits from public, catalog_runtime_api, catalog_test;
revoke all on function api.preprod1_admin_login_rate_limit_take(bytea,integer,integer,integer) from public, catalog_test;
grant execute on function api.preprod1_admin_login_rate_limit_take(bytea,integer,integer,integer) to catalog_runtime_api;

reset role;

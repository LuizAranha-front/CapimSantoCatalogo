-- BETA-ANALYTICS-1: HTTP-only foundation; no Supabase migration.
begin;
set local role catalog_owner;

create table private.analytics_visits (
  id bigint generated always as identity primary key,
  visitor_hash bytea not null check (pg_catalog.octet_length(visitor_hash) = 32),
  visit_hash bytea not null unique check (pg_catalog.octet_length(visit_hash) = 32),
  started_at timestamptz not null default pg_catalog.clock_timestamp(),
  last_seen_at timestamptz not null default pg_catalog.clock_timestamp(),
  created_at timestamptz not null default pg_catalog.clock_timestamp()
);
create index analytics_visits_visitor_idx on private.analytics_visits(visitor_hash);
create index analytics_visits_started_idx on private.analytics_visits(started_at);

create function api.record_analytics_visit(p_visitor_hash bytea, p_visit_hash bytea)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if p_visitor_hash is null or pg_catalog.octet_length(p_visitor_hash) <> 32
    or p_visit_hash is null or pg_catalog.octet_length(p_visit_hash) <> 32 then
    raise exception using errcode = '22023', message = 'INVALID_ANALYTICS_HASH';
  end if;
  insert into private.analytics_visits(visitor_hash, visit_hash, started_at, last_seen_at, created_at)
    values (p_visitor_hash, p_visit_hash, v_now, v_now, v_now)
    on conflict (visit_hash) do nothing;
end $$;

revoke all on private.analytics_visits from public, catalog_runtime_api, catalog_test;
revoke all on sequence private.analytics_visits_id_seq from public, catalog_runtime_api, catalog_test;
revoke all on function api.record_analytics_visit(bytea,bytea) from public, catalog_test;
grant execute on function api.record_analytics_visit(bytea,bytea) to catalog_runtime_api;
commit;

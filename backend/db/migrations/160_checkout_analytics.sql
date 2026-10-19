begin;
set local role catalog_owner;
create table private.analytics_checkout_attempts (
  id bigint generated always as identity primary key,
  attempt_hash bytea not null unique check (octet_length(attempt_hash)=32),
  visitor_hash bytea not null check (octet_length(visitor_hash)=32),
  visit_hash bytea not null check (octet_length(visit_hash)=32),
  started_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check (completed_at is null or completed_at >= started_at)
);
create index analytics_checkout_started_idx on private.analytics_checkout_attempts(started_at);
create index analytics_checkout_completed_idx on private.analytics_checkout_attempts(completed_at) where completed_at is not null;
create function api.start_analytics_checkout(p_attempt bytea,p_visitor bytea,p_visit bytea)
returns void language plpgsql security definer set search_path='' as $$
declare v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if p_attempt is null or pg_catalog.octet_length(p_attempt)<>32
    or p_visitor is null or pg_catalog.octet_length(p_visitor)<>32
    or p_visit is null or pg_catalog.octet_length(p_visit)<>32 then
    raise exception using errcode='22023',message='INVALID_ANALYTICS_HASH';
  end if;
  insert into private.analytics_checkout_attempts(attempt_hash,visitor_hash,visit_hash,started_at,created_at)
  values(p_attempt,p_visitor,p_visit,v_now,v_now) on conflict(attempt_hash) do nothing;
end $$;
create function api.complete_analytics_checkout(p_attempt bytea)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_count integer;
begin
  if p_attempt is null or pg_catalog.octet_length(p_attempt)<>32 then
    raise exception using errcode='22023',message='INVALID_ANALYTICS_HASH';
  end if;
  update private.analytics_checkout_attempts set completed_at=pg_catalog.clock_timestamp()
  where attempt_hash=p_attempt and completed_at is null;
  get diagnostics v_count = row_count;
  return v_count=1;
end $$;
-- Reusable query contract; no public/admin aggregate endpoint in this phase.
create function private.analytics_checkout_state(p_started timestamptz,p_completed timestamptz,p_now timestamptz)
returns text language sql immutable set search_path='' as $$
  select case when p_completed is not null then 'completed'
    when p_started <= p_now - interval '24 hours' then 'abandoned' else 'in_progress' end
$$;
revoke all on private.analytics_checkout_attempts from public,catalog_runtime_api,catalog_test;
revoke all on sequence private.analytics_checkout_attempts_id_seq from public,catalog_runtime_api,catalog_test;
revoke all on function api.start_analytics_checkout(bytea,bytea,bytea),api.complete_analytics_checkout(bytea),
  private.analytics_checkout_state(timestamptz,timestamptz,timestamptz) from public,catalog_test;
grant execute on function api.start_analytics_checkout(bytea,bytea,bytea),api.complete_analytics_checkout(bytea) to catalog_runtime_api;
commit;

\set ON_ERROR_STOP on
begin;
set local role catalog_owner;
-- Artificial hash fixtures only; all changes roll back.
delete from private.analytics_visits;
set local role catalog_runtime_api;
select api.record_analytics_visit(decode(repeat('01',32),'hex'), decode(repeat('11',32),'hex'));
select api.record_analytics_visit(decode(repeat('01',32),'hex'), decode(repeat('11',32),'hex'));
select api.record_analytics_visit(decode(repeat('01',32),'hex'), decode(repeat('12',32),'hex'));
select api.record_analytics_visit(decode(repeat('02',32),'hex'), decode(repeat('13',32),'hex'));
-- A conflicting visitor cannot overwrite the association of an existing visit.
select api.record_analytics_visit(decode(repeat('02',32),'hex'), decode(repeat('11',32),'hex'));
do $$
begin
  begin
    perform * from private.analytics_visits;
    raise exception 'SELECT must be denied';
  exception when insufficient_privilege then null; end;
  begin
    insert into private.analytics_visits(visitor_hash,visit_hash) values (decode(repeat('01',32),'hex'),decode(repeat('14',32),'hex'));
    raise exception 'INSERT must be denied';
  exception when insufficient_privilege then null; end;
  begin
    update private.analytics_visits set last_seen_at=now();
    raise exception 'UPDATE must be denied';
  exception when insufficient_privilege then null; end;
  begin
    delete from private.analytics_visits;
    raise exception 'DELETE must be denied';
  exception when insufficient_privilege then null; end;
  begin
    perform api.record_analytics_visit(null,decode(repeat('14',32),'hex'));
    raise exception 'NULL must be denied';
  exception when invalid_parameter_value then null; end;
  begin
    perform api.record_analytics_visit(decode('01','hex'),decode(repeat('14',32),'hex'));
    raise exception 'Invalid hash must be denied';
  exception when invalid_parameter_value then null; end;
end $$;
set local role catalog_owner;
do $$
begin
  if (select count(*) from private.analytics_visits) <> 3 then raise exception 'Expected 3 visits'; end if;
  if (select count(distinct visitor_hash) from private.analytics_visits) <> 2 then raise exception 'Expected 2 visitors'; end if;
  if exists(select from private.analytics_visits where started_at < transaction_timestamp()
    or started_at > clock_timestamp() or started_at <> created_at or last_seen_at <> started_at) then
    raise exception 'Timestamps must be server-side and stable';
  end if;
  if (select visitor_hash from private.analytics_visits where visit_hash=decode(repeat('11',32),'hex')) <> decode(repeat('01',32),'hex') then
    raise exception 'Original visitor must remain immutable';
  end if;
  if (select count(*) from information_schema.columns where table_schema='private' and table_name='analytics_visits') <> 6 then
    raise exception 'Unexpected analytics columns';
  end if;
  if exists(select from private.analytics_visits where octet_length(visitor_hash) <> 32 or octet_length(visit_hash) <> 32) then
    raise exception 'Only digests allowed';
  end if;
  begin
    insert into private.analytics_visits(visitor_hash,visit_hash) values (decode(repeat('01',32),'hex'),decode(repeat('11',32),'hex'));
    raise exception 'Unique visit must be enforced';
  exception when unique_violation then null; end;
end $$;
rollback;
\echo 'PASS: analytics SQL assertions (13): idempotency, 3 visits/2 visitors, server timestamps, immutable association, hash-only schema, unique constraint, runtime EXECUTE and denied CRUD/invalid input.'

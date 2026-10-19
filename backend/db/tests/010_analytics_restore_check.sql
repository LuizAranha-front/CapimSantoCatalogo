\set ON_ERROR_STOP on
begin;
do $$ begin
  if (select count(*) from private.analytics_visits) <> 100
    or (select count(distinct visitor_hash) from private.analytics_visits) <> 20 then
    raise exception 'Restored data mismatch';
  end if;
  if not has_function_privilege('catalog_runtime_api','api.record_analytics_visit(bytea,bytea)','EXECUTE')
    or has_table_privilege('catalog_runtime_api','private.analytics_visits','SELECT,INSERT,UPDATE,DELETE') then
    raise exception 'Restored privileges mismatch';
  end if;
  if exists(select from private.analytics_visits where started_at <> last_seen_at or started_at <> created_at) then
    raise exception 'Restored timestamps mismatch';
  end if;
end $$;
set local role catalog_runtime_api;
select api.record_analytics_visit(decode(lpad('1',64,'0'),'hex'),decode(lpad('1',64,'0'),'hex'));
reset role;
do $$ begin
  if (select count(*) from private.analytics_visits) <> 100 then raise exception 'Restored duplicate counted'; end if;
end $$;
rollback;
\echo 'PASS: restored analytics data, timestamps, EXECUTE-only privileges and unique idempotency.'

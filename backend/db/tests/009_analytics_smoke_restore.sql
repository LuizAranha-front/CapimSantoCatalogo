\set ON_ERROR_STOP on
-- Only run in a disposable experimental database, never in an operational DB.
begin;
set local role catalog_runtime_api;
\timing on
select api.record_analytics_visit(
  decode(lpad(to_hex(n % 20),64,'0'),'hex'),
  decode(lpad(to_hex(n),64,'0'),'hex'))
from generate_series(1,100) n;
\timing off
reset role;
do $$ begin
  if (select count(*) from private.analytics_visits) <> 100
    or (select count(distinct visitor_hash) from private.analytics_visits) <> 20 then
    raise exception 'Unexpected smoke totals';
  end if;
end $$;
-- Conflict uses the unique index; no table scan or N+1 lookup is needed.
explain (analyze, buffers)
insert into private.analytics_visits(visitor_hash,visit_hash)
values (decode(lpad('1',64,'0'),'hex'),decode(lpad('1',64,'0'),'hex'))
on conflict(visit_hash) do nothing;
commit;

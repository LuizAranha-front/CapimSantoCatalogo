\set ON_ERROR_STOP on
begin;
create function pg_temp.check_analytics(ok boolean, label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAIL: %',label; end if; end $$;
set local role catalog_owner;
delete from private.analytics_visits;
delete from private.analytics_checkout_attempts;
insert into private.local_admin_identities(id,email,password_hash) values
('a3000000-0000-4000-8000-000000000001','analytics-sql@example.test','$argon2id$synthetic');

select pg_temp.check_analytics(private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,today,checkout,terminalConversionRate}' is null,'zero denominator');
select pg_temp.check_analytics(private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,last30Days,traffic,visits}'='0','empty visits');

-- Includes one microsecond before each lower boundary and at/after the exclusive upper boundary.
insert into private.analytics_visits(visitor_hash,visit_hash,started_at)
select decode(lpad(to_hex(n%2),64,'0'),'hex'),decode(lpad(to_hex(n),64,'0'),'hex'),t
from (values
 (1,'2026-10-19 14:59:59.999999Z'::timestamptz),(2,'2026-10-19 03:00Z'),
 (3,'2026-10-19 02:59:59.999999Z'),(4,'2026-10-13 03:00Z'),
 (5,'2026-10-13 02:59:59.999999Z'),(6,'2026-09-20 03:00Z'),
 (7,'2026-09-20 02:59:59.999999Z'),(8,'2026-10-19 15:00Z'),(9,'2026-10-20 03:00Z')) f(n,t);
insert into private.analytics_checkout_attempts(attempt_hash,visitor_hash,visit_hash,started_at)
select visit_hash,visitor_hash,visit_hash,started_at from private.analytics_visits;
select pg_temp.check_analytics(private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,today,traffic,visits}'='2','today boundaries');
select pg_temp.check_analytics(private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,last7Days,traffic,visits}'='4','seven calendar days');
select pg_temp.check_analytics(private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,last30Days,traffic,visits}'='6','thirty calendar days');
select pg_temp.check_analytics(private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,last30Days,traffic,uniqueVisitors}'='2','distinct visitors');
select pg_temp.check_analytics(private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,today,checkout,started}'='2','today checkout cohort');
select pg_temp.check_analytics(private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,last7Days,checkout,started}'='4','seven day checkout cohort');
select pg_temp.check_analytics(private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,last30Days,checkout,started}'='6','thirty day checkout cohort');
set local timezone='Asia/Tokyo';
select pg_temp.check_analytics((private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,today,from}')::timestamptz='2026-10-19 03:00Z'::timestamptz,'business timezone independent of connection');
select pg_temp.check_analytics(private.admin_analytics_snapshot('2026-10-19 03:00Z') #>> '{periods,today,traffic,visits}'='0','midnight upper boundary');
delete from private.analytics_checkout_attempts;
insert into private.analytics_checkout_attempts(attempt_hash,visitor_hash,visit_hash,started_at,completed_at)
select decode(lpad(to_hex(n),64,'0'),'hex'),decode(repeat('ab',32),'hex'),decode(repeat('cd',32),'hex'),
 '2026-10-19 15:00Z'::timestamptz-age,case when done then '2026-10-19 14:00Z'::timestamptz else null end
from (values (1,interval '23 hours',false),(2,interval '24 hours',false),
 (3,interval '24 hours' - interval '1 microsecond',false),(4,interval '25 hours',false),
 (5,interval '26 hours',true),(6,interval '48 hours',true)) f(n,age,done);
select pg_temp.check_analytics(private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,last7Days,checkout,started}'='6','all states started');
select pg_temp.check_analytics(private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,last7Days,checkout,inProgress}'='2','less than exactly 24h');
select pg_temp.check_analytics(private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,last7Days,checkout,abandoned}'='2','exactly 24h abandoned');
select pg_temp.check_analytics(private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,last7Days,checkout,completed}'='2','completed overrides age');
select pg_temp.check_analytics((private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,last7Days,checkout,terminalConversionRate}')::numeric=0.5,'conversion excludes in progress');
select pg_temp.check_analytics((private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,last7Days,checkout,terminalAbandonmentRate}')::numeric=0.5,'abandonment denominator');
update private.analytics_checkout_attempts set completed_at='2026-10-19 14:59Z' where attempt_hash=decode(lpad('4',64,'0'),'hex');
select pg_temp.check_analytics((private.admin_analytics_snapshot('2026-10-19 15:00Z') #>> '{periods,last7Days,checkout,terminalConversionRate}')::numeric=0.75,'late completion changes terminal rate');
select pg_temp.check_analytics(private.admin_analytics_snapshot('2026-10-19 15:00Z')::text !~ 'visitor_hash|visit_hash|attempt_hash|phone|customer|orderId|items','no raw identifiers');
select pg_temp.check_analytics(has_function_privilege('catalog_runtime_api','api.admin_analytics_summary(uuid)','EXECUTE'),'runtime aggregate execute');
select pg_temp.check_analytics(not has_function_privilege('catalog_test','api.admin_analytics_summary(uuid)','EXECUTE'),'test role denied');
select pg_temp.check_analytics(not has_function_privilege('catalog_runtime_api','private.admin_analytics_snapshot(timestamptz)','EXECUTE'),'clock helper denied');
select pg_temp.check_analytics(not has_table_privilege('catalog_runtime_api','private.analytics_visits','SELECT,INSERT,UPDATE,DELETE'),'visits CRUD denied');
select pg_temp.check_analytics(not has_table_privilege('catalog_runtime_api','private.analytics_checkout_attempts','SELECT,INSERT,UPDATE,DELETE'),'checkout CRUD denied');
select pg_temp.check_analytics((select prosecdef and proowner='catalog_owner'::regrole and proconfig @> array['search_path=""'] from pg_proc where oid='api.admin_analytics_summary(uuid)'::regprocedure),'definer owner and empty search_path');
set local role catalog_runtime_api;
select pg_temp.check_analytics(api.admin_analytics_summary('a3000000-0000-4000-8000-000000000001')->>'timezone'='America/Fortaleza','active actor aggregate');
do $$ begin
  begin perform api.admin_analytics_summary(null); raise exception 'Missing actor accepted';
  exception when insufficient_privilege then null; end;
end $$;
set local role catalog_owner;
update private.local_admin_identities set is_active=false where id='a3000000-0000-4000-8000-000000000001';
set local role catalog_runtime_api;
do $$ begin
  begin perform api.admin_analytics_summary('a3000000-0000-4000-8000-000000000001'); raise exception 'Inactive actor accepted';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
\echo 'PASS: admin analytics 26 assertions plus missing/inactive actor denial; calendar boundaries, exact 24h, late completion, rates and private privileges.'

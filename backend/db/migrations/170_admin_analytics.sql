-- Aggregate-only admin read. Runtime cannot choose the reporting clock.
begin;
set local role catalog_owner;

create function private.admin_analytics_snapshot(p_now timestamptz)
returns jsonb language sql stable set search_path = '' as $$
  with windows(key, start_at) as (
    select key, (local_day - days)::timestamp at time zone 'America/Fortaleza'
    from (values ('today',0),('last7Days',6),('last30Days',29)) w(key,days)
    cross join lateral (select (p_now at time zone 'America/Fortaleza')::date local_day) d
  ), traffic as (
    select w.key, count(v.id) visits, count(distinct v.visitor_hash) visitors
    from windows w left join private.analytics_visits v
      on v.started_at >= w.start_at and v.started_at < p_now
    group by w.key
  ), funnel as (
    select w.key, count(a.id) started,
      count(a.id) filter (where private.analytics_checkout_state(a.started_at,a.completed_at,p_now)='in_progress') in_progress,
      count(a.id) filter (where private.analytics_checkout_state(a.started_at,a.completed_at,p_now)='abandoned') abandoned,
      count(a.id) filter (where private.analytics_checkout_state(a.started_at,a.completed_at,p_now)='completed') completed
    from windows w left join private.analytics_checkout_attempts a
      on a.started_at >= w.start_at and a.started_at < p_now
    group by w.key
  )
  select pg_catalog.jsonb_build_object('timezone','America/Fortaleza','generatedAt',p_now,
    'periods',pg_catalog.jsonb_object_agg(w.key,pg_catalog.jsonb_build_object(
      'from',w.start_at,'to',p_now,
      'traffic',pg_catalog.jsonb_build_object('visits',t.visits,'uniqueVisitors',t.visitors),
      'checkout',pg_catalog.jsonb_build_object('started',f.started,'inProgress',f.in_progress,
        'abandoned',f.abandoned,'completed',f.completed,
        'terminalConversionRate',f.completed::numeric/nullif(f.completed+f.abandoned,0),
        'terminalAbandonmentRate',f.abandoned::numeric/nullif(f.completed+f.abandoned,0)))))
  from windows w join traffic t using(key) join funnel f using(key)
$$;

create function api.admin_analytics_summary(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.local4_require_actor(p_actor);
  return private.admin_analytics_snapshot(pg_catalog.statement_timestamp());
end $$;

revoke all on function private.admin_analytics_snapshot(timestamptz) from public,catalog_runtime_api,catalog_test;
revoke all on function api.admin_analytics_summary(uuid) from public,catalog_runtime_api,catalog_test;
grant execute on function api.admin_analytics_summary(uuid) to catalog_runtime_api;
commit;

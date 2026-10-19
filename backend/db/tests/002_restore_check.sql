\set ON_ERROR_STOP on
select (select count(*)=1 from private.orders where idempotency_key='92000000-0000-0000-0000-000000000001') and
       (select count(*)=1 from private.categories where id='concurrency-test') and
       to_regprocedure('api.create_order(jsonb)') is not null and
       to_regclass('private.local_admin_identities') is not null and
       to_regclass('private.local_admin_sessions') is not null and
       to_regprocedure('api.local_admin_session_resolve(bytea,integer)') is not null and
       to_regprocedure('api.local4_admin_catalog(uuid)') is not null and
       to_regclass('private.local_order_rate_limits') is not null and
       to_regprocedure('api.local5_create_order(jsonb,bytea,integer,integer,integer)') is not null and
       to_regprocedure('api.local6_admin_orders_list(uuid,text,integer,integer,text,date,date)') is not null and
       to_regprocedure('api.local6_admin_order_detail(uuid,bigint)') is not null and
       to_regprocedure('api.local6_admin_order_transition(uuid,bigint,bigint,text)') is not null and
       to_regclass('private.local_admin_login_rate_limits') is not null and
       to_regprocedure('api.preprod1_admin_login_rate_limit_take(bytea,integer,integer,integer)') is not null and
       to_regclass('private.analytics_visits') is not null and
       to_regclass('private.analytics_checkout_attempts') is not null and
       to_regprocedure('api.start_analytics_checkout(bytea,bytea,bytea)') is not null and
       to_regprocedure('api.complete_analytics_checkout(bytea)') is not null and
       to_regprocedure('api.admin_analytics_summary(uuid)') is not null and
       has_function_privilege('catalog_runtime_api','api.admin_analytics_summary(uuid)','EXECUTE') and
       not has_function_privilege('catalog_runtime_api','private.admin_analytics_snapshot(timestamptz)','EXECUTE') and
       to_regprocedure('api.record_analytics_visit(bytea,bytea)') is not null and
       has_function_privilege('catalog_runtime_api','api.record_analytics_visit(bytea,bytea)','EXECUTE') and
       not has_table_privilege('catalog_runtime_api','private.analytics_visits','SELECT,INSERT,UPDATE,DELETE') as restore_ok \gset
\if :restore_ok
  \echo 'PASS: restored schema, LOCAL-1 fixtures, LOCAL-2..6, and PRE-PROD-1 entry points are complete.'
\else
  \echo 'Restore check failed.'
  do $$ begin raise exception 'Restore check failed.'; end $$;
\endif

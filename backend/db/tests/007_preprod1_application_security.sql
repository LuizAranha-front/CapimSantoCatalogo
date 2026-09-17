\set ON_ERROR_STOP on
begin;

set role catalog_owner;
truncate private.local_admin_login_rate_limits;
reset role;

set role catalog_runtime_api;
select api.preprod1_admin_login_rate_limit_take(
  pg_catalog.decode(pg_catalog.repeat('11', 32), 'hex'), 100, 2, 900
) as first_allowed \gset
select api.preprod1_admin_login_rate_limit_take(
  pg_catalog.decode(pg_catalog.repeat('11', 32), 'hex'), 100, 2, 900
) as second_allowed \gset
select not api.preprod1_admin_login_rate_limit_take(
  pg_catalog.decode(pg_catalog.repeat('11', 32), 'hex'), 100, 2, 900
) as third_blocked \gset

\if :first_allowed
\else
  do $$ begin raise exception 'First identifier attempt must be allowed.'; end $$;
\endif
\if :second_allowed
\else
  do $$ begin raise exception 'Second identifier attempt must be allowed.'; end $$;
\endif
\if :third_blocked
\else
  do $$ begin raise exception 'Third identifier attempt must be blocked.'; end $$;
\endif

do $$
begin
  begin
    perform * from private.local_admin_login_rate_limits;
    raise exception 'Runtime table read unexpectedly succeeded.';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from private.local_admin_login_rate_limits;
    raise exception 'Runtime table delete unexpectedly succeeded.';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set role catalog_owner;
truncate private.local_admin_login_rate_limits;
reset role;
set role catalog_runtime_api;
select api.preprod1_admin_login_rate_limit_take(pg_catalog.decode(pg_catalog.repeat('21', 32), 'hex'), 2, 100, 900) as global_first \gset
select api.preprod1_admin_login_rate_limit_take(pg_catalog.decode(pg_catalog.repeat('22', 32), 'hex'), 2, 100, 900) as global_second \gset
select not api.preprod1_admin_login_rate_limit_take(pg_catalog.decode(pg_catalog.repeat('23', 32), 'hex'), 2, 100, 900) as global_third_blocked \gset
\if :global_first
\else
  do $$ begin raise exception 'First global attempt must be allowed.'; end $$;
\endif
\if :global_second
\else
  do $$ begin raise exception 'Second global attempt must be allowed.'; end $$;
\endif
\if :global_third_blocked
\else
  do $$ begin raise exception 'Third global attempt must be blocked.'; end $$;
\endif
reset role;

set role catalog_owner;
update private.local_admin_login_rate_limits
set window_started_at = pg_catalog.clock_timestamp() - interval '901 seconds';
reset role;

set role catalog_runtime_api;
select api.preprod1_admin_login_rate_limit_take(
  pg_catalog.decode(pg_catalog.repeat('11', 32), 'hex'), 100, 2, 900
) as expired_window_allowed \gset
\if :expired_window_allowed
\else
  do $$ begin raise exception 'Expired window must reset atomically.'; end $$;
\endif
reset role;

select not has_table_privilege('catalog_runtime_api', 'private.local_admin_login_rate_limits', 'SELECT')
  and not has_table_privilege('catalog_runtime_api', 'private.local_admin_login_rate_limits', 'INSERT')
  and not has_table_privilege('catalog_runtime_api', 'private.local_admin_login_rate_limits', 'UPDATE')
  and not has_table_privilege('catalog_runtime_api', 'private.local_admin_login_rate_limits', 'DELETE')
  and has_function_privilege('catalog_runtime_api', 'api.preprod1_admin_login_rate_limit_take(bytea,integer,integer,integer)', 'EXECUTE')
  and not exists (
    select 1 from information_schema.columns
    where table_schema='private' and table_name='local_admin_login_rate_limits'
      and column_name like '%email%'
  ) as privileges_ok \gset
\if :privileges_ok
  \echo 'PASS: PRE-PROD-1 login limiter is private, digest-only, persistent, and windowed.'
\else
  do $$ begin raise exception 'PRE-PROD-1 privilege or storage contract failed.'; end $$;
\endif

rollback;

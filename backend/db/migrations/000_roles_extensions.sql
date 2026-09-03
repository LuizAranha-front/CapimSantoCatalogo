-- LOCAL-1 vanilla PostgreSQL bootstrap.
-- Ported from infrastructure assumptions across the Supabase migration track.
\if :{?expected_database}
\else
  \echo 'expected_database is required'
  \quit 3
\endif
select :'expected_database' = current_database() as target_ok \gset
\if :target_ok
\else
  \echo 'Refusing migration: unexpected database'
  \quit 3
\endif

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'catalog_owner') then
    create role catalog_owner nologin nosuperuser nocreatedb nocreaterole noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'catalog_runtime_api') then
    create role catalog_runtime_api nologin nosuperuser nocreatedb nocreaterole noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'catalog_test') then
    create role catalog_test nologin nosuperuser nocreatedb nocreaterole noinherit;
  end if;
end
$$;

create schema if not exists extensions authorization catalog_owner;
create extension if not exists unaccent with schema extensions;
create extension if not exists pgcrypto with schema extensions;
alter schema extensions owner to catalog_owner;
revoke all on database :DBNAME from public;
grant connect, create, temporary on database :DBNAME to catalog_owner;
grant connect on database :DBNAME to catalog_runtime_api, catalog_test;

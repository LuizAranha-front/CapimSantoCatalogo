-- LOCAL-2 only: login role for the host-run API.
-- catalog_runtime_api remains the reusable privilege group.
\if :{?api_password}
\else
  \echo 'api_password is required'
  \quit 3
\endif

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'catalog_api_local') then
    create role catalog_api_local
      login nosuperuser nocreatedb nocreaterole inherit
      in role catalog_runtime_api;
  end if;
end
$$;

alter role catalog_api_local inherit;
select format('alter role catalog_api_local password %L', :'api_password') \gexec

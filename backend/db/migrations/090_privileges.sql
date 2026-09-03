-- LOCAL-1 least-privilege boundary.
set role catalog_owner;
revoke all on schema private from public, catalog_runtime_api, catalog_test;
revoke all on all tables in schema private from public, catalog_runtime_api, catalog_test;
revoke all on all sequences in schema private from public, catalog_runtime_api, catalog_test;
revoke execute on all functions in schema private from public, catalog_runtime_api, catalog_test;
alter default privileges for role catalog_owner in schema private revoke all on tables from public;
alter default privileges for role catalog_owner in schema private revoke all on sequences from public;
alter default privileges for role catalog_owner in schema private revoke execute on functions from public;

revoke all on schema api from public, catalog_runtime_api, catalog_test;
revoke execute on all functions in schema api from public, catalog_runtime_api, catalog_test;
grant usage on schema api to catalog_runtime_api;
grant execute on function api.list_public_categories() to catalog_runtime_api;
grant execute on function api.list_public_products() to catalog_runtime_api;
grant execute on function api.create_order(jsonb) to catalog_runtime_api;
reset role;


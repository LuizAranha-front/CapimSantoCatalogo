\set ON_ERROR_STOP on
\ir migrations/000_roles_extensions.sql
\ir migrations/010_catalog_domain.sql
\ir migrations/020_domain_helpers.sql
\ir migrations/030_public_catalog.sql
\ir migrations/040_orders_domain.sql
\ir migrations/050_create_order.sql
\ir migrations/060_local1_domain_verification.sql
\ir migrations/090_privileges.sql
\ir migrations/095_local_api_login.sql
\ir migrations/100_local_admin_auth.sql
\ir migrations/110_local_admin_catalog.sql
\ir migrations/120_local_public_order_protection.sql
\ir migrations/130_local_admin_orders.sql
\ir migrations/140_preprod1_login_security.sql
\ir migrations/150_anonymous_visit_analytics.sql
\ir migrations/160_checkout_analytics.sql
\ir migrations/170_admin_analytics.sql

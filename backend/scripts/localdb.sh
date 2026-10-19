#!/usr/bin/env sh
set -eu
ROOT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
BACKEND_DIR="$ROOT_DIR/backend"
ENV_FILE="$BACKEND_DIR/.env"
COMPOSE_FILE="$BACKEND_DIR/docker/compose.yaml"
test -f "$ENV_FILE" || { echo 'Copy backend/.env.example to backend/.env first.' >&2; exit 2; }
compose() { docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"; }
wait_healthy() {
  attempts=0
  until compose exec -T postgres sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null 2>&1; do
    attempts=$((attempts + 1)); test "$attempts" -lt 60 || { echo 'PostgreSQL did not become healthy.' >&2; exit 2; }; sleep 1
  done
}
case "${1:-}" in
  up) compose up -d postgres; wait_healthy ;;
  migrate) wait_healthy; compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -v expected_database="$POSTGRES_DB" -v api_password="$CATALOG_API_PASSWORD" -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/migrate.sql' ;;
  test) wait_healthy; compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/tests/001_portability_smoke.sql' ;;
  auth-test) wait_healthy; compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/tests/003_local_admin_auth.sql' ;;
  admin-catalog-test) wait_healthy; compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/tests/004_local_admin_catalog.sql' ;;
  public-order-test) wait_healthy; compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/tests/005_local_public_order_protection.sql' ;;
  admin-orders-test) wait_healthy; compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/tests/006_local_admin_orders.sql' ;;
  application-security-test) wait_healthy; compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/tests/007_preprod1_application_security.sql' ;;
  dump-restore) wait_healthy; compose exec -T postgres sh -c 'set -eu; test "$POSTGRES_DB" = capim_santo_local; rm -f /tmp/local1.dump; pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /tmp/local1.dump; dropdb --if-exists -U "$POSTGRES_USER" capim_santo_restore_check; createdb -U "$POSTGRES_USER" capim_santo_restore_check; pg_restore -U "$POSTGRES_USER" -d capim_santo_restore_check /tmp/local1.dump; psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d capim_santo_restore_check -f /workspace/db/tests/002_restore_check.sql; dropdb -U "$POSTGRES_USER" capim_santo_restore_check; rm -f /tmp/local1.dump' ;;
  analytics-test) wait_healthy; compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/tests/008_analytics_visits.sql -f /workspace/db/tests/011_checkout_analytics.sql -f /workspace/db/tests/013_admin_analytics.sql' ;;
  reset)
    db=$(sed -n 's/^POSTGRES_DB=//p' "$ENV_FILE" | tail -n 1); confirm=$(sed -n 's/^LOCALDB_CONFIRM=//p' "$ENV_FILE" | tail -n 1)
    test "$db" = capim_santo_local && test "$confirm" = "$db" || { echo 'Refusing reset: local target confirmation is missing.' >&2; exit 3; }
    compose down --volumes ;;
  down) compose down ;;
  *) echo 'Usage: localdb.sh up|migrate|test|auth-test|admin-catalog-test|public-order-test|admin-orders-test|application-security-test|analytics-test|dump-restore|reset|down' >&2; exit 2 ;;
esac

# Experimental vanilla PostgreSQL and HTTP backend

## BETA-ANALYTICS-3 admin aggregates

Migration 170 adds `api.admin_analytics_summary(uuid)` for the session-derived active admin actor. `GET /api/admin/analytics` returns only three fixed aggregate windows, with `Cache-Control: no-store` and the existing admin security headers. It is a read: the same session authentication as admin catalog/orders applies; CSRF/Origin enforcement on writes remains unchanged. No public aggregate route exists. Collection may be disabled while an authenticated admin reads historical aggregates.

`/admin/analytics` uses the HTTP admin repository; the Supabase driver shows unavailable without a hidden HTTP call. Windows are calendar days in America/Fortaleza: today, today plus six preceding days, today plus 29 preceding days. Bounds are `[local midnight, statement timestamp)`, including partial today. Cohorts use `started_at`; classification uses the same server instant and the existing 24-hour helper. Rates are fractions in [0,1], or null without terminal attempts.

Apply the normal migration track through 170 to the intended local HTTP database before using the page. This phase validated an isolated disposable database; it did not update a running persistent database. `analytics-test` runs 008/011/013; 013 is rollback-only and uses artificial fixtures. See [phase 3 report](../docs/BETA_ANALYTICS_3_REPORT.md) for evidence and remaining real-use gates.

## BETA-ANALYTICS-2 checkout foundation

Migration 160 adds private hash-only checkout attempts, EXECUTE-only start/completion entry points and a private derived classification helper. `POST /api/analytics/checkout/start` accepts exactly visitorId/visitId/checkoutAttemptId UUID v4 (256 bytes), returns 204 and shares the existing analytics opt-in/secret. No public completion route exists.

POST /api/orders accepts optional checkoutAttemptId outside `order`. After a confirmed **new** SQL order, completion is best-effort; failure preserves commercial success. A legitimate order replay never converts another attempt or retries completion, avoiding duplicate conversions without linking analytics to orders; this may undercount after initial analytics failure. Pricing/inventory/idempotency/Turnstile/quotas remain unchanged. [Design and limitations](../docs/BETA_ANALYTICS_DESIGN.md).

`localdb.ps1 analytics-test` / `localdb.sh analytics-test` runs visit and checkout SQL suites with rollback. Test 012 verifies a disposable restore containing two synthetic attempts (one completed), then rolls back its assertions. Runtime has no private CRUD. Full API integrations must run sequentially to avoid legacy fixture interference. No dashboard or aggregate endpoint is included.

## BETA-ANALYTICS-1 HTTP visit foundation

Migration 150 adds private hash-only visits and EXECUTE-only `api.record_analytics_visit(bytea,bytea)`. `POST /api/analytics/visit` accepts only visitorId/visitId UUID v4 (256-byte body), hashes them with separate HMAC domains and returns 204. No raw identifiers, PII, IP, URL or device metadata are persisted/logged. SQL sets timestamps and rejects duplicate rows through a unique visit hash.

Enable explicitly with `ANALYTICS_ENABLED=true` plus dedicated `ANALYTICS_HMAC_SECRET` (at least 32 random characters; not any existing critical secret/database password). Default is disabled; examples contain placeholders only. HTTP frontend tracking fails silently and Supabase mode does not track. No funnel or analytics UI is included. Full contracts, approximation/abuse limits and unresolved privacy/retention decisions: [BETA_ANALYTICS_DESIGN](../docs/BETA_ANALYTICS_DESIGN.md).

Run `localdb.ps1 analytics-test` / `localdb.sh analytics-test` after clean migration. The analytics SQL suite rolls back fixtures. Tests 009/010 are only for an empty disposable smoke/restore database. Run API integration files sequentially against disposable DB state (`node --test --test-concurrency=1 test/integration/*.test.js`); existing audit cleanups can interfere when files run concurrently. No reset of an existing database is necessary to verify clean bootstrap in a separate disposable environment.

## PRE-PROD-1 application security

Administrative login limiting is persistent and atomic in PostgreSQL: a global bucket and an identifier bucket are shared by every API process and survive process restarts. The API normalizes the email and sends only its HMAC-SHA-256 digest, derived with the dedicated `AUTH_ABUSE_HMAC_SECRET`; the limiter table contains no raw email. This secret must contain at least 32 random characters and must not be reused as the order-abuse, Turnstile, or database secret. Server secrets must never use a `VITE_*` name. Runtime has EXECUTE only on the narrow limiter entry point and no table CRUD. If PostgreSQL is unavailable, login returns a sanitized `AUTH_UNAVAILABLE` 503 and does not fall back to memory or report invalid credentials.

Fastify sets `X-Content-Type-Options`, clickjacking, referrer, permissions, and same-origin resource-policy headers on its responses. Administrative API responses additionally use `Cache-Control: no-store`. HSTS awaits the production TLS/reverse-proxy decision; frontend CSP belongs to the static frontend/deployment boundary; and proxy trust remains disabled until that topology is approved. Login-limiter cleanup remains assigned to the later operational-maintenance phase rather than PRE-PROD-1.

Run its database gate after migration with:

    .\backend\scripts\localdb.ps1 application-security-test

This directory contains the isolated LOCAL-1/2 backend and LOCAL-3 admin-auth experiments. Supabase remains the official backend; these commands do not connect to the Supabase DEV project.

## Scope

- Official PostgreSQL 17 image only.
- No PostgREST, GoTrue, Realtime, Storage, or Edge Functions. LOCAL-5 uses only Cloudflare's official Turnstile test configuration.
- Domain tables remain in the private schema.
- catalog_runtime_api has no table CRUD and receives only explicit SQL entry-point execution.
- LOCAL-2 adds the read-only catalog; LOCAL-3 adds local admin identity/session; LOCAL-4 adds admin catalog; LOCAL-5 adds protected public orders; LOCAL-6 adds admin orders.
- Functions prefixed private.local1_ verify domain portability only and are not granted to the runtime role.

## Run

Copy backend/.env.example to backend/.env and replace its disposable local password.

PowerShell commands:

    .\backend\scripts\localdb.ps1 up
    .\backend\scripts\localdb.ps1 migrate
    .\backend\scripts\localdb.ps1 test
    .\backend\scripts\localdb.ps1 auth-test
    .\backend\scripts\concurrency.ps1
    .\backend\scripts\localdb.ps1 public-order-test
    .\backend\scripts\localdb.ps1 admin-orders-test
    .\backend\scripts\localdb.ps1 dump-restore

POSIX commands:

    ./backend/scripts/localdb.sh up
    ./backend/scripts/localdb.sh migrate
    ./backend/scripts/localdb.sh test
    ./backend/scripts/localdb.sh auth-test
    ./backend/scripts/localdb.sh public-order-test
    ./backend/scripts/localdb.sh admin-orders-test
    ./backend/scripts/localdb.sh dump-restore

The migration runner is ordered plain psql; every migration records its Supabase provenance. Historical migrations remain unchanged.

## Reset and shutdown

reset destroys only this Compose volume and refuses to run unless POSTGRES_DB and LOCALDB_CONFIRM both equal capim_santo_local. down preserves the volume.

    .\backend\scripts\localdb.ps1 down
    .\backend\scripts\localdb.ps1 reset

The dump/restore proof creates a temporary custom-format dump inside the container, restores it into capim_santo_restore_check, verifies it, and removes both. It is not a production backup design.

## LOCAL-2 read-only HTTP catalog

The simplest development topology is retained: PostgreSQL 17 runs in Docker and the API runs directly on the host with Node.js 22.9 through 24. The API has its own locked dependencies under `backend/api` and connects as the restricted `catalog_api_local` login, never as `postgres` or `catalog_owner`.

After copying both example env files and replacing the disposable local passwords, start and migrate PostgreSQL as above. Then configure the API:

    Copy-Item backend/api/.env.example backend/api/.env
    cd backend/api
    npm.cmd ci
    npm.cmd start

The API env requires `DATABASE_URL`, `API_HOST`, `API_PORT`, and `APP_ORIGIN`. `DB_CONNECTION_TIMEOUT_MS` and `DB_STATEMENT_TIMEOUT_MS` are optional bounded timeout controls. Do not expose the PostgreSQL port outside the local machine and do not place database credentials in Vite env files.

Run the frontend in explicit experimental HTTP mode from the repository root:

    $env:VITE_BACKEND_DRIVER='http'
    $env:VITE_API_BASE_URL='http://127.0.0.1:3100'
    npm.cmd run dev

If `VITE_BACKEND_DRIVER` is absent, the official Supabase repository remains selected. An HTTP failure never falls back to Supabase, seeds, or localStorage.

API checks:

    cd backend/api
    npm.cmd test
    $env:TEST_DATABASE_URL='postgresql://postgres:<local-owner-password>@127.0.0.1:55432/capim_santo_local'
    $env:DATABASE_URL='postgresql://catalog_api_local:<local-api-password>@127.0.0.1:55432/capim_santo_local'
    $env:API_HOST='127.0.0.1'
    $env:API_PORT='3100'
    $env:APP_ORIGIN='http://127.0.0.1:5173'
    npm.cmd run test:integration

`GET /health` reports process liveness without querying PostgreSQL. `GET /ready` performs a cheap database check and returns not-ready if PostgreSQL is unavailable; the process starts without an aggressive reconnect loop. `SIGINT` and `SIGTERM` stop Fastify and close the single PostgreSQL pool.

Stop the API with Ctrl+C, then preserve or remove the local database using the `down` or guarded `reset` commands above.

## LOCAL-4 experimental admin catalog

With `VITE_BACKEND_DRIVER=http`, categories, products, product lifecycle, and inventory use `HttpAdminCatalogRepository` and these authenticated routes:

- `GET /api/admin/catalog`
- `POST /api/admin/categories`
- `POST /api/admin/products`
- `PATCH /api/admin/products/:id`
- `POST /api/admin/products/:id/lifecycle`
- `PATCH /api/admin/products/:id/inventory`

Every route derives the actor from the LOCAL-3 server-side session. Mutations require exact Origin and the session-bound CSRF header. Node validates HTTP shape but PostgreSQL remains authoritative for cents, SKU, version, lifecycle, inventory, constraints, and audit. Mutations are never retried automatically after transport uncertainty.

The runtime role has EXECUTE only on the `api.local4_admin_*` entry points and no CRUD on catalog or audit tables. Administrative reads are aggregated without N+1 queries. Successful controller mutations retain the existing explicit reload confirmation behavior, which also refreshes the public catalog on its normal reload lifecycle; LOCAL-4 adds no Realtime.

Run the separate SQL gate with:

    .\backend\scripts\localdb.ps1 admin-catalog-test

The full local integration test bootstraps an artificial identity, logs in, performs the administrative use cases, verifies the audit actor, and cleans up its fixtures. Admin orders remain explicitly unavailable in HTTP mode until LOCAL-6. Image upload/storage is also outside LOCAL-4: existing textual image references are preserved.

## LOCAL-5 experimental public order HTTP

With `VITE_BACKEND_DRIVER=http`, public checkout sends only `POST /api/orders` through `HttpOrderRepository`. The body separates canonical `order` material from the ephemeral `challengeToken`; that token is verified server-side and is never stored, included in order idempotency, or logged.

Local browser runs use Cloudflare's official always-pass test site key `1x00000000000000000000AA` in `VITE_TURNSTILE_SITE_KEY` and its official matching test secret from `backend/api/.env.example`. Set `TURNSTILE_TEST_MODE=true` only for local/test runs. The API still calls Cloudflare Siteverify and requires `success: true`, but does not require hostname/action because the official dummy response may return `hostname: example.com` without an action. Test mode requires a recognized official dummy secret and startup rejects it in production.

Production must use `TURNSTILE_TEST_MODE=false` (the default) with real credentials. Normal mode strictly requires `success: true`, the configured `TURNSTILE_EXPECTED_HOSTNAME`, and the configured `TURNSTILE_EXPECTED_ACTION`. Production startup also rejects all known official dummy secrets, even if test mode is false. Cloudflare does not document `metadata.result_with_testing_key` as a stable Siteverify contract, so local test-mode authorization is anchored to the explicit non-production flag plus a recognized official dummy secret instead of that response field.

The API obtains canonical Brazilian phone digits from PostgreSQL and derives an opaque HMAC-SHA-256 bucket using `ORDER_ABUSE_HMAC_SECRET`. This secret must contain at least 32 random characters and stay only in the API environment. PostgreSQL atomically counts global and phone buckets in a private table. Existing same-key/same-material replay is handled before quota; blocked requests return a structured result so their counters commit instead of rolling back. Runtime cannot execute the older unprotected `api.create_order(jsonb)` entry point.

Initial local values are 50 global attempts and 5 attempts per canonical phone in a 900-second window. These are **INITIAL LOCAL VALUE â€” MUST BE VALIDATED BEFORE BETA PROD**, configured by `ORDER_LIMIT_GLOBAL`, `ORDER_LIMIT_PER_PHONE`, and `ORDER_LIMIT_WINDOW_SECONDS`. An owner-only cleanup entry point removes expired buckets; LOCAL-5 adds no scheduler.

Automated API tests inject the challenge verifier and require no Internet. Run `localdb.ps1 public-order-test`, `backend/scripts/concurrency.ps1`, and API integration with the usual runtime/test database URLs. For browser smoke, start HTTP mode with the official test site key and confirm Network uses `127.0.0.1:3100/api/orders`, never a Supabase `create_order` RPC. Challenge, rate-limit, and API failures preserve form/cart; retry uses a fresh token with the same idempotency key.

## LOCAL-6 experimental admin orders HTTP

With `VITE_BACKEND_DRIVER=http`, Admin Orders uses `HttpAdminOrderRepository` and the authenticated routes `GET /api/admin/orders`, `GET /api/admin/orders/:id`, and `POST /api/admin/orders/:id/lifecycle`. The list preserves the existing active/history, status, Fortaleza civil-date, limit, and offset contract. Active polling remains read-only at 15 seconds, pauses while hidden, and avoids overlapping requests.

Every request requires a valid LOCAL-3 session and rechecks the active admin server-side. Lifecycle writes additionally require exact Origin and the session CSRF token. The browser never supplies the actor; Fastify derives it from the session and passes it to narrow PostgreSQL entry points. The runtime role retains no CRUD privileges on orders, items, inventory, or audit tables, and order PII is available only through authenticated detail/list entry points.

Lifecycle remains PostgreSQL-authoritative and versioned. HTTP transport failures are never retried automatically: the existing detail controller marks the outcome uncertain and performs a read-only detail recovery to reconcile the committed remote status/version. Supabase mode continues using `SupabaseAdminOrderRepository` with no fallback or mixed backend.

Run the isolated SQL proof with `localdb.ps1 admin-orders-test` and the API integration with the usual `TEST_DATABASE_URL` and runtime `DATABASE_URL`. For browser smoke, use only artificial local orders, verify Admin Orders requests target `127.0.0.1:<API_PORT>/api/admin/orders`, confirm polling emits only non-overlapping GET requests every 15 seconds, perform one allowed transition, refresh to confirm persistence, and log out. Response-loss recovery is covered deterministically by the existing controller harness when browser-side interruption is not practical.

## LOCAL-3 experimental admin auth

In explicit `VITE_BACKEND_DRIVER=http` mode, the frontend selects `HttpAuthRepository`; Supabase Auth remains unchanged and is selected in `supabase` mode. There is no fallback between providers. LOCAL-3 proves only identity/session/guards, not an HTTP administrative data backend.

The API exposes `POST`, `GET`, and `DELETE /api/admin/session`. Login accepts only email/password, returns no session token, and sets an opaque session cookie. The runtime database login can execute narrow `api.local_admin_*` functions but has no table CRUD. PostgreSQL stores only SHA-256 token/CSRF digests; passwords use Argon2id with OWASP's 19 MiB, time cost 2, parallelism 1 baseline. Local measurement is printed by the offline command without printing the password or hash.

Initial experimental defaults are an 8-hour absolute lifetime and 30-minute idle lifetime. They are configurable with `SESSION_ABSOLUTE_SECONDS` and `SESSION_IDLE_SECONDS`; idle cannot exceed absolute. Login limiting combines a global bucket (50 attempts) and an email-derived opaque bucket (5 attempts) per 15-minute window. `APP_ORIGIN` is exact, credentialed CORS never uses a wildcard, and administrative writes require matching Origin plus a session-bound CSRF header where a session exists.

Local HTTP uses `capim_admin_session` with `HttpOnly`, `SameSite=Strict`, and `Path=/`; Secure is intentionally omitted so `127.0.0.1` HTTP works. Production configuration requires HTTPS and uses `__Host-capim_admin_session` with Secure, HttpOnly, Path=/, SameSite=Strict, and no Domain. The readable CSRF cookie is not an authentication credential. Neither token is stored in localStorage/sessionStorage.

Create the first admin through the offline owner connection only (never configure `BOOTSTRAP_DATABASE_URL` as the API's runtime URL):

    cd backend/api
    $env:BOOTSTRAP_DATABASE_URL='postgresql://postgres:<local-owner-password>@127.0.0.1:55432/capim_santo_local'
    npm.cmd run admin:bootstrap -- --email admin@example.test

The command prompts for a password without echoing it and refuses to overwrite an existing identity. Explicit password rotation also revokes every session:

    npm.cmd run admin:bootstrap -- --email admin@example.test --rotate

There is no email password reset in HTTP mode. Use the offline rotation command. Disabling an identity takes effect on the next session resolution because active status is revalidated against PostgreSQL. Logout revokes the current session and expires both cookies; expired/revoked session cleanup is available to the database owner through `api.local_admin_expired_sessions_cleanup()` and is not granted to the runtime role.

## LOCAL-7 operational validation

The local topology is PostgreSQL on `127.0.0.1:55432`, Fastify on `127.0.0.1:3100`, and Vite on `127.0.0.1:5173`. Start PostgreSQL and migrate before starting the API, then start Vite with the selected build-time driver. A normal PowerShell cold start is:

    .\backend\scripts\localdb.ps1 up
    .\backend\scripts\localdb.ps1 migrate
    Set-Location backend/api
    npm.cmd start
    Set-Location ../..
    $env:VITE_BACKEND_DRIVER='http'
    $env:VITE_API_BASE_URL='http://127.0.0.1:3100'
    npm.cmd run dev

The API deliberately supports degraded startup: `/health` remains 200 while PostgreSQL is down, `/ready` and DB-backed routes return sanitized 503 responses, and the existing pool recovers after PostgreSQL returns without an API restart. Sessions, public-order idempotency, and public rate-limit buckets are stored in PostgreSQL and therefore survive API restarts. The login limiter is process-local and resets on API restart. Vite holds no critical server state; driver changes (`supabase`/`http`) require a Vite restart because environment composition is startup/build-time. Neither driver falls back to the other.

Authenticated admin navigation exposes `Sair`, which uses the selected auth repository. A confirmed logout revokes the server session, expires its cookies, and redirects to `/admin/login`; a failed request preserves the last confirmed authenticated UI state.

For a full local validation, run the SQL gates listed above, `npm.cmd test` and `npm.cmd run test:integration` in `backend/api`, all repository-root test scripts, then `validate:catalog`, `build`, `lint`, and `localdb.ps1 dump-restore`. Migrations are expected to run once against a fresh database; they are not promised to be idempotent on an already migrated database. The restore harness uses a fresh disposable target and validates schema, catalog/inventory/order/auth tables, audit, credentials, idempotency/rate-limit persistence, and LOCAL-1..6 entry points. It does not retain a production backup artifact.

Operational maintenance remains explicit: schedule owner-only expired-session cleanup and rate-limit cleanup in production, and implement automated off-host backup/restore drills. Unresolved LOCAL-8 decisions include image hosting/storage, monitoring and log aggregation, TLS/reverse proxy, secrets management, deployment/rollback, colocating PostgreSQL and API on one Droplet, and the process-local login limiter. Realtime remains intentionally absent.

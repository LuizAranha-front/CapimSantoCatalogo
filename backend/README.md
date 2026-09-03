# Experimental vanilla PostgreSQL and HTTP backend

This directory contains the isolated LOCAL-1/2 backend and LOCAL-3 admin-auth experiments. Supabase remains the official backend; these commands do not connect to the Supabase DEV project.

## Scope

- Official PostgreSQL 17 image only.
- No PostgREST, GoTrue, Realtime, Storage, Edge Functions, or Turnstile.
- Domain tables remain in the private schema.
- catalog_runtime_api has no table CRUD and receives only explicit SQL entry-point execution.
- LOCAL-2 adds the read-only catalog. LOCAL-3 adds only local admin identity, session, and auth guards; it does not port admin products, inventory, orders, or checkout to HTTP.
- Functions prefixed private.local1_ verify domain portability only and are not granted to the runtime role.

## Run

Copy backend/.env.example to backend/.env and replace its disposable local password.

PowerShell commands:

    .\backend\scripts\localdb.ps1 up
    .\backend\scripts\localdb.ps1 migrate
    .\backend\scripts\localdb.ps1 test
    .\backend\scripts\localdb.ps1 auth-test
    .\backend\scripts\concurrency.ps1
    .\backend\scripts\localdb.ps1 dump-restore

POSIX commands:

    ./backend/scripts/localdb.sh up
    ./backend/scripts/localdb.sh migrate
    ./backend/scripts/localdb.sh test
    ./backend/scripts/localdb.sh auth-test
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

The full local integration test bootstraps an artificial identity, logs in, performs the administrative use cases, verifies the audit actor, and cleans up its fixtures. HTTP orders and admin orders are deliberately rejected as not implemented instead of falling back to Supabase; they remain assigned to LOCAL-5 and LOCAL-6. Image upload/storage is also outside LOCAL-4: existing textual image references are preserved.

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

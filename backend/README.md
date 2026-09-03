# Experimental vanilla PostgreSQL and read-only HTTP backend

This directory contains the isolated LOCAL-1 PostgreSQL and LOCAL-2 read-only HTTP experiments. Supabase remains the official backend; these commands do not connect to the Supabase DEV project.

## Scope

- Official PostgreSQL 17 image only.
- No PostgREST, GoTrue, Realtime, Storage, Edge Functions, sessions, or Turnstile.
- Domain tables remain in the private schema.
- catalog_runtime_api has no table CRUD and receives only explicit SQL entry-point execution.
- LOCAL-2 adds only a Fastify `GET /api/catalog`, plus liveness and readiness endpoints. It does not add auth, admin, checkout, or orders over HTTP.
- Admin identity is deferred to LOCAL-3. Functions prefixed private.local1_ verify domain portability only and are not granted to the runtime role.

## Run

Copy backend/.env.example to backend/.env and replace its disposable local password.

PowerShell commands:

    .\backend\scripts\localdb.ps1 up
    .\backend\scripts\localdb.ps1 migrate
    .\backend\scripts\localdb.ps1 test
    .\backend\scripts\concurrency.ps1
    .\backend\scripts\localdb.ps1 dump-restore

POSIX commands:

    ./backend/scripts/localdb.sh up
    ./backend/scripts/localdb.sh migrate
    ./backend/scripts/localdb.sh test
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

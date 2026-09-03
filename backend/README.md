# Experimental vanilla PostgreSQL backend

This directory is the isolated LOCAL-1 experiment. Supabase remains the official backend; these commands do not connect to the Supabase DEV project.

## Scope

- Official PostgreSQL 17 image only.
- No PostgREST, GoTrue, Realtime, Storage, Edge Functions, Node API, sessions, or Turnstile.
- Domain tables remain in the private schema.
- catalog_runtime_api has no table CRUD and receives only explicit SQL entry-point execution.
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


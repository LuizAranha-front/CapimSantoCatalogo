$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$backend = (Resolve-Path (Join-Path $root 'backend')).Path
$envFile = Join-Path $backend '.env'
$composeFile = Join-Path $backend 'docker\compose.yaml'
if (-not (Test-Path -LiteralPath $envFile)) { throw 'Copy backend/.env.example to backend/.env first.' }

function Invoke-Compose([string[]]$ComposeArgs) {
  & docker compose --env-file $envFile -f $composeFile @ComposeArgs
  if ($LASTEXITCODE -ne 0) { throw 'Docker Compose command failed.' }
}
function Wait-Postgres {
  foreach ($attempt in 1..60) {
    & docker compose --env-file $envFile -f $composeFile exec -T postgres sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' *> $null
    if ($LASTEXITCODE -eq 0) { return }
    Start-Sleep -Seconds 1
  }
  throw 'PostgreSQL did not become healthy.'
}

switch ($args[0]) {
  'up' { Invoke-Compose @('up','-d','postgres'); Wait-Postgres }
  'migrate' {
    Wait-Postgres
    Invoke-Compose @('exec','-T','postgres','sh','-c','psql -v ON_ERROR_STOP=1 -v expected_database="$POSTGRES_DB" -v api_password="$CATALOG_API_PASSWORD" -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/migrate.sql')
  }
  'test' {
    Wait-Postgres
    Invoke-Compose @('exec','-T','postgres','sh','-c','psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/tests/001_portability_smoke.sql')
  }
  'auth-test' {
    Wait-Postgres
    Invoke-Compose @('exec','-T','postgres','sh','-c','psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/tests/003_local_admin_auth.sql')
  }
  'admin-catalog-test' {
    Wait-Postgres
    Invoke-Compose @('exec','-T','postgres','sh','-c','psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/tests/004_local_admin_catalog.sql')
  }
  'public-order-test' {
    Wait-Postgres
    Invoke-Compose @('exec','-T','postgres','sh','-c','psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/tests/005_local_public_order_protection.sql')
  }
  'admin-orders-test' {
    Wait-Postgres
    Invoke-Compose @('exec','-T','postgres','sh','-c','psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/tests/006_local_admin_orders.sql')
  }
  'application-security-test' {
    Wait-Postgres
    Invoke-Compose @('exec','-T','postgres','sh','-c','psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/tests/007_preprod1_application_security.sql')
  }
  'analytics-test' {
    Wait-Postgres
    Invoke-Compose @('exec','-T','postgres','sh','-c','psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/tests/008_analytics_visits.sql')
    Invoke-Compose @('exec','-T','postgres','sh','-c','psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/tests/011_checkout_analytics.sql')
    Invoke-Compose @('exec','-T','postgres','sh','-c','psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /workspace/db/tests/013_admin_analytics.sql')
  }
  'dump-restore' {
    Wait-Postgres
    Invoke-Compose @('exec','-T','postgres','sh','-c','set -eu; test "$POSTGRES_DB" = capim_santo_local; rm -f /tmp/local1.dump; pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /tmp/local1.dump; dropdb --if-exists -U "$POSTGRES_USER" capim_santo_restore_check; createdb -U "$POSTGRES_USER" capim_santo_restore_check; pg_restore -U "$POSTGRES_USER" -d capim_santo_restore_check /tmp/local1.dump; psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d capim_santo_restore_check -f /workspace/db/tests/002_restore_check.sql; dropdb -U "$POSTGRES_USER" capim_santo_restore_check; rm -f /tmp/local1.dump')
  }
  'reset' {
    $settings = @{}
    Get-Content -LiteralPath $envFile | ForEach-Object { if ($_ -match '^([^#=]+)=(.*)$') { $settings[$matches[1]] = $matches[2] } }
    if ($settings.POSTGRES_DB -ne 'capim_santo_local' -or $settings.LOCALDB_CONFIRM -ne $settings.POSTGRES_DB) { throw 'Refusing reset: local target confirmation is missing.' }
    if (-not $composeFile.StartsWith($backend, [StringComparison]::OrdinalIgnoreCase)) { throw 'Refusing reset outside backend workspace.' }
    Invoke-Compose @('down','--volumes')
  }
  'down' { Invoke-Compose @('down') }
  default { throw 'Usage: localdb.ps1 up|migrate|test|auth-test|admin-catalog-test|public-order-test|admin-orders-test|application-security-test|analytics-test|dump-restore|reset|down' }
}

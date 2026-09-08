$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$envFile = Join-Path $root 'backend\.env'
$composeFile = Join-Path $root 'backend\docker\compose.yaml'
$prefix = @('compose','--env-file',$envFile,'-f',$composeFile)
$setup = @'
set role catalog_owner;
select private.local1_create_category('Concurrency Test');
select private.local1_create_product('{"slug":"concurrency-unit","name":"Concurrency Unit","categoryId":"concurrency-test","isAvailable":true,"isFeatured":false,"saleType":"unit","priceCents":100,"properties":[]}'::jsonb);
select private.local1_change_product_lifecycle((select id from private.products where slug='concurrency-unit'),1,'publish');
reset role;
'@
$setup | & docker @prefix exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
if ($LASTEXITCODE -ne 0) { throw 'Concurrency fixture setup failed.' }
$sql = @'
select id as product_id from private.products where slug='concurrency-unit' \gset
set role catalog_runtime_api;
select api.local5_create_order(jsonb_build_object(
  'idempotencyKey','92000000-0000-0000-0000-000000000001',
  'customer',jsonb_build_object('name','Concurrent Test','phone','85987654321'),
  'fulfillment',jsonb_build_object('type','pickup'),
  'items',jsonb_build_array(jsonb_build_object('productId',:product_id,'saleType','unit','quantity',1))
), decode(repeat('22',32),'hex'), 50, 5, 900)->'order'->>'orderCode';
'@
$jobs = 1..2 | ForEach-Object {
  Start-Job -ScriptBlock {
    param($dockerPrefix, $statement)
    $out = $statement | & docker @dockerPrefix exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
    [pscustomobject]@{ ExitCode=$LASTEXITCODE; Code=($out | Select-Object -Last 1) }
  } -ArgumentList (,$prefix), $sql
}
$jobs | Wait-Job | Out-Null
$results = @($jobs | Receive-Job)
$jobs | Remove-Job
if ($results.Count -ne 2 -or $results[0].ExitCode -ne 0 -or $results[1].ExitCode -ne 0 -or $results[0].Code -ne $results[1].Code) {
  throw 'Concurrent same-key calls did not return the same order code.'
}
$check = 'select count(*) from private.orders where idempotency_key=$$92000000-0000-0000-0000-000000000001$$;'
$count = $check | & docker @prefix exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
if ($LASTEXITCODE -ne 0 -or ($count | Select-Object -Last 1) -ne '1') { throw 'Concurrent same-key calls created more than one order.' }
$quotaCheck = 'select count(*) from private.local_order_rate_limits where request_count=1 and (bucket_type=$$global$$ or bucket_key=decode(repeat($$22$$,32),$$hex$$));'
$quotaCount = $quotaCheck | & docker @prefix exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
if ($LASTEXITCODE -ne 0 -or ($quotaCount | Select-Object -Last 1) -ne '2') { throw 'Concurrent replay consumed quota more than once.' }
'PASS: same-key concurrent calls returned one order and consumed quota once.'

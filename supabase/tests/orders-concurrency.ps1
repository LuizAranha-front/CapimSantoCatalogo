$ErrorActionPreference = 'Stop'

$containerName = 'supabase_db_CapimSantoCatalogo'
$categoryId = 'order-concurrency-test'
$productId = 920001
$idempotencyKey = '12000000-0000-0000-0000-000000000001'

function Invoke-LocalSql([string]$Sql) {
  $output = $Sql | & docker exec -i $containerName psql -v ON_ERROR_STOP=1 -U postgres -d postgres -At
  if ($LASTEXITCODE -ne 0) { throw 'Local PostgreSQL command failed.' }
  return $output
}

$setupSql = @"
insert into private.categories(id,name,normalized_name,sort_order)
values ('$categoryId','Order Concurrency Test','$categoryId',999998);
insert into private.products(
  id,sku,slug,name,category_id,status,is_available,is_featured,
  sale_type,price_mode,price_cents,currency
) values (
  $productId,'TEST-ORDER-CONCURRENCY','order-concurrency-product','Concurrent Order Product',
  '$categoryId','active',true,false,'unit','per_unit',500,'BRL'
);
insert into private.inventory(product_id,tracking_mode,available_quantity)
values ($productId,'tracked',10);
"@

$cleanupSql = @"
delete from private.audit_log where action='order.create'
  and entity_id in (select id::text from private.orders where idempotency_key='$idempotencyKey'::uuid);
delete from private.orders where idempotency_key='$idempotencyKey'::uuid;
delete from private.inventory where product_id=$productId;
delete from private.products where id=$productId;
delete from private.categories where id='$categoryId';
"@

$callSql = @"
begin;
set local role anon;
select api.create_order('{"idempotencyKey":"$idempotencyKey","customer":{"name":"Concurrent Test","phone":"85999999999"},"fulfillment":{"type":"pickup"},"items":[{"productId":$productId,"saleType":"unit","quantity":2}]}'::jsonb)->>'orderCode';
commit;
"@

try {
  Invoke-LocalSql $setupSql | Out-Null
  $jobs = 1..2 | ForEach-Object {
    Start-Job -ScriptBlock {
      param($container, $statement)
      $result = $statement | & docker exec -i $container psql -v ON_ERROR_STOP=1 -U postgres -d postgres -At
      if ($LASTEXITCODE -ne 0) { throw 'Concurrent order session failed.' }
      return ($result | Where-Object { $_ -match '^[0-9a-f-]{36}$' } | Select-Object -First 1)
    } -ArgumentList $containerName, $callSql
  }

  $jobs | Wait-Job | Out-Null
  $failedJobs = @($jobs | Where-Object State -ne 'Completed')
  $codes = @($jobs | Receive-Job)
  $jobs | Remove-Job
  if ($failedJobs.Count -ne 0) { throw 'At least one concurrent order session failed.' }
  if ($codes.Count -ne 2 -or $codes[0] -ne $codes[1]) {
    throw "Concurrent responses differ: $($codes -join ',')"
  }

  $result = Invoke-LocalSql @"
select
  (select count(*) from private.orders where idempotency_key='$idempotencyKey'::uuid) || ',' ||
  (select count(*) from private.order_items where order_id in (select id from private.orders where idempotency_key='$idempotencyKey'::uuid)) || ',' ||
  (select count(*) from private.audit_log where action='order.create' and entity_id in (select id::text from private.orders where idempotency_key='$idempotencyKey'::uuid)) || ',' ||
  (select available_quantity from private.inventory where product_id=$productId) || ',' ||
  (select version from private.inventory where product_id=$productId);
"@
  if ($result -ne '1,1,1,10,1') {
    throw "Concurrency assertion failed: expected 1,1,1,10,1; got $result"
  }
  'PASS: concurrent replay returned one order code, one order/item/audit, and unchanged inventory.'
}
finally {
  Invoke-LocalSql $cleanupSql | Out-Null
}

$ErrorActionPreference = 'Stop'

$containerName = 'supabase_db_CapimSantoCatalogo'
$adminId = '30000000-0000-0000-0000-000000000001'
$categoryId = 'concurrency-test'
$slugPrefix = 'concurrency-product-'

function Invoke-LocalSql([string]$Sql) {
  $output = $Sql | & docker exec -i $containerName psql -v ON_ERROR_STOP=1 -U postgres -d postgres -At
  if ($LASTEXITCODE -ne 0) {
    throw "Local PostgreSQL command failed."
  }
  return $output
}

$setupSql = @"
insert into auth.users(id,email)
values ('$adminId','concurrency@test.local')
on conflict (id) do nothing;
insert into private.admin_users(user_id,role,is_active)
values ('$adminId','admin',true)
on conflict (user_id) do update set is_active=true;
insert into private.categories(id,name,normalized_name,sort_order)
values ('$categoryId','Concurrency Test','$categoryId',999999)
on conflict (id) do nothing;
"@

$cleanupSql = @"
delete from private.audit_log where actor_user_id='$adminId'::uuid;
delete from private.inventory where product_id in (select id from private.products where slug like '$slugPrefix%');
delete from private.products where slug like '$slugPrefix%';
delete from private.categories where id='$categoryId';
delete from private.admin_users where user_id='$adminId'::uuid;
delete from auth.users where id='$adminId'::uuid;
"@

try {
  Invoke-LocalSql $setupSql | Out-Null

  $jobs = 1..2 | ForEach-Object {
    $number = $_
    $sql = @"
begin;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"$adminId","role":"authenticated","aal":"aal2"}',true);
select api.admin_create_product('{"slug":"$slugPrefix$number","name":"Concurrent $number","categoryId":"$categoryId","isAvailable":true,"isFeatured":false,"saleType":"unit","priceCents":100,"properties":[]}'::jsonb);
commit;
"@
    Start-Job -ScriptBlock {
      param($container, $statement)
      $statement | & docker exec -i $container psql -v ON_ERROR_STOP=1 -U postgres -d postgres -At
      if ($LASTEXITCODE -ne 0) { throw 'Concurrent PostgreSQL session failed.' }
    } -ArgumentList $containerName, $sql
  }

  $jobs | Wait-Job | Out-Null
  $failedJobs = @($jobs | Where-Object State -ne 'Completed')
  $jobOutput = $jobs | Receive-Job
  $jobs | Remove-Job
  if ($failedJobs.Count -ne 0) { throw 'At least one concurrent session failed.' }

  $result = Invoke-LocalSql @"
select count(*) || ',' || count(distinct id) || ',' || count(distinct lower(sku)) || ',' ||
       (select count(*) from private.inventory i join private.products p on p.id=i.product_id where p.slug like '$slugPrefix%')
from private.products where slug like '$slugPrefix%';
"@
  if ($result -ne '2,2,2,2') {
    throw "Concurrency assertion failed: expected 2,2,2,2; got $result"
  }
  'PASS: two concurrent creates produced distinct IDs, distinct SKUs, and one Inventory each.'
}
finally {
  Invoke-LocalSql $cleanupSql | Out-Null
}

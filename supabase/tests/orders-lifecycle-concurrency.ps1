$ErrorActionPreference = 'Stop'

$containerName = 'supabase_db_CapimSantoCatalogo'
$adminId = '81000000-0000-0000-0000-000000000001'
$categoryId = 'order-lifecycle-concurrency'
$productA = 940001
$productB = 940002

function Invoke-LocalSql([string]$Sql) {
  $output = $Sql | & docker exec -i $containerName psql -v ON_ERROR_STOP=1 -U postgres -d postgres -At
  if ($LASTEXITCODE -ne 0) { throw 'Local PostgreSQL command failed.' }
  return $output
}

function Invoke-ConcurrentSql([string[]]$Statements) {
  $jobs = $Statements | ForEach-Object {
    Start-Job -ScriptBlock {
      param($container, $statement)
      $output = $statement | & docker exec -i $container psql -v ON_ERROR_STOP=1 -U postgres -d postgres -At 2>&1
      [pscustomobject]@{ ExitCode = $LASTEXITCODE; Output = ($output -join "`n") }
    } -ArgumentList $containerName, $_
  }
  $jobs | Wait-Job | Out-Null
  $results = @($jobs | Receive-Job)
  $jobs | Remove-Job
  return $results
}

$setupSql = @"
insert into auth.users(id,email) values ('$adminId','order-lifecycle-concurrency@test.local');
insert into private.admin_users(user_id,role,is_active) values ('$adminId','admin',true);
insert into private.categories(id,name,normalized_name,sort_order)
values ('$categoryId','Order Lifecycle Concurrency','$categoryId',999997);
insert into private.products(id,sku,slug,name,category_id,status,is_available,is_featured,sale_type,price_mode,price_cents,currency)
values
 ($productA,'OLC-A','olc-a','OLC A','$categoryId','active',true,false,'unit','per_unit',100,'BRL'),
 ($productB,'OLC-B','olc-b','OLC B','$categoryId','active',true,false,'unit','per_unit',100,'BRL');
insert into private.inventory(product_id,tracking_mode,available_quantity) values
 ($productA,'tracked',1000),($productB,'tracked',1000);
insert into private.orders(public_code,idempotency_key,request_hash,status,customer_name,customer_phone,fulfillment_type,total_cents)
values
 ('14000000-0000-0000-0000-000000000001','14000000-0000-0000-0000-000000000011','ca','pending','Concurrent A','85900000001','pickup',70000),
 ('14000000-0000-0000-0000-000000000002','14000000-0000-0000-0000-000000000012','cb','pending','Concurrent B','85900000002','pickup',70000),
 ('14000000-0000-0000-0000-000000000003','14000000-0000-0000-0000-000000000013','same','pending','Concurrent Same','85900000003','pickup',10000),
 ('14000000-0000-0000-0000-000000000004','14000000-0000-0000-0000-000000000014','ab','pending','Concurrent AB','85900000004','pickup',10000),
 ('14000000-0000-0000-0000-000000000005','14000000-0000-0000-0000-000000000015','ba','pending','Concurrent BA','85900000005','pickup',10000);
insert into private.order_items(order_id,product_id,product_name,product_sku,sale_type,quantity,selection_price_cents,line_total_cents,inventory_quantity)
values
 ((select id from private.orders where request_hash='ca'),$productA,'OLC A','OLC-A','unit',700,100,70000,700),
 ((select id from private.orders where request_hash='cb'),$productA,'OLC A','OLC-A','unit',700,100,70000,700),
 ((select id from private.orders where request_hash='same'),$productB,'OLC B','OLC-B','unit',100,100,10000,100),
 ((select id from private.orders where request_hash='ab'),$productA,'OLC A','OLC-A','unit',50,100,5000,50),
 ((select id from private.orders where request_hash='ab'),$productB,'OLC B','OLC-B','unit',50,100,5000,50),
 ((select id from private.orders where request_hash='ba'),$productB,'OLC B','OLC-B','unit',50,100,5000,50),
 ((select id from private.orders where request_hash='ba'),$productA,'OLC A','OLC-A','unit',50,100,5000,50);
"@

$cleanupSql = @"
delete from private.audit_log where actor_user_id='$adminId'::uuid;
delete from private.orders where request_hash in ('ca','cb','same','ab','ba');
delete from private.inventory where product_id in ($productA,$productB);
delete from private.products where id in ($productA,$productB);
delete from private.categories where id='$categoryId';
delete from private.admin_users where user_id='$adminId'::uuid;
delete from auth.users where id='$adminId'::uuid;
"@

function New-ConfirmSql([long]$OrderId) {
  return @"
begin;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"$adminId","role":"authenticated"}',true);
select api.admin_change_order_lifecycle($OrderId,1,'confirm')->>'status';
commit;
"@
}

try {
  Invoke-LocalSql $setupSql | Out-Null
  $ids = (Invoke-LocalSql "select string_agg(id::text,',' order by request_hash) from private.orders where request_hash in ('ab','ba','ca','cb','same');") -split ','
  $abId,$baId,$aId,$bId,$sameId = [long[]]$ids

  $competing = Invoke-ConcurrentSql @((New-ConfirmSql $aId),(New-ConfirmSql $bId))
  if (@($competing | Where-Object ExitCode -eq 0).Count -ne 1) {
    throw 'Competing orders did not produce exactly one successful confirmation.'
  }
  $competingState = Invoke-LocalSql @"
select
 (select count(*) from private.orders where request_hash in ('ca','cb') and status='confirmed') || ',' ||
 (select count(*) from private.orders where request_hash in ('ca','cb') and status='pending') || ',' ||
 (select available_quantity from private.inventory where product_id=$productA) || ',' ||
 (select count(*) from private.audit_log where actor_user_id='$adminId'::uuid and action='order.lifecycle.confirm');
"@
  if ($competingState -ne '1,1,300,1') { throw "Competing stock assertion failed: $competingState" }

  $same = Invoke-ConcurrentSql @((New-ConfirmSql $sameId),(New-ConfirmSql $sameId))
  if (@($same | Where-Object ExitCode -eq 0).Count -ne 1) {
    throw 'Same-order race did not produce exactly one successful confirmation.'
  }
  $sameState = Invoke-LocalSql @"
select
 (select status from private.orders where request_hash='same') || ',' ||
 (select available_quantity from private.inventory where product_id=$productB) || ',' ||
 (select version from private.inventory where product_id=$productB) || ',' ||
 (select count(*) from private.audit_log where actor_user_id='$adminId'::uuid and action='order.lifecycle.confirm');
"@
  if ($sameState -ne 'confirmed,900,2,2') { throw "Same-order assertion failed: $sameState" }

  $ordered = Invoke-ConcurrentSql @((New-ConfirmSql $abId),(New-ConfirmSql $baId))
  if (@($ordered | Where-Object ExitCode -ne 0).Count -ne 0) {
    throw "Ordered multi-product confirmations failed or deadlocked: $($ordered.Output -join ' | ')"
  }
  $orderedState = Invoke-LocalSql @"
select
 (select count(*) from private.orders where request_hash in ('ab','ba') and status='confirmed') || ',' ||
 (select available_quantity from private.inventory where product_id=$productA) || ',' ||
 (select available_quantity from private.inventory where product_id=$productB) || ',' ||
 (select count(*) from private.audit_log where actor_user_id='$adminId'::uuid and action='order.lifecycle.confirm');
"@
  if ($orderedState -ne '2,200,800,4') { throw "Lock ordering assertion failed: $orderedState" }

  'PASS: competing stock prevented oversell; same order decremented once; opposite item order completed without deadlock.'
}
finally {
  Invoke-LocalSql $cleanupSql | Out-Null
}

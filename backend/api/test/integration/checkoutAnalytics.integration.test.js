import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, createHmac } from 'node:crypto'
import pg from 'pg'
import { buildApp } from '../../src/app.js'
import { loadApiConfig } from '../../src/config.js'
import { createDatabase } from '../../src/database.js'

test('real checkout start/order/completion preserves replay quota, canonical material and fail-soft success',async(t)=>{
  if(!process.env.TEST_DATABASE_URL)return t.skip('TEST_DATABASE_URL required')
  const owner=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL,max:1})
  const config={...loadApiConfig(process.env),analyticsEnabled:true,analyticsHmacSecret:'artificial-checkout-integration-secret-123456',orderLimitGlobal:100,orderLimitPerPhone:10}
  const db=createDatabase(config)
  let failCompletion=false
  const database={query:(sql,args)=>{
    if(failCompletion&&sql.includes('complete_analytics_checkout'))return Promise.reject(Error('private-failure'))
    return db.query(sql,args)
  },end:()=>db.end()}
  const logs=[]
  const app=await buildApp({config,database,turnstileVerifier:{async verify(){}},logger:{stream:{write:s=>logs.push(s)}}})
  const ids=Array.from({length:3},()=>randomUUID()),keys=[randomUUID(),randomUUID()]
  const hash=id=>createHmac('sha256',config.analyticsHmacSecret).update(`checkout:${id}`).digest()
  const hashes=ids.map(hash)
  try{
    await owner.query(`set role catalog_owner; select private.local1_create_category('ANALYTICS TWO'); select private.local1_create_product('{"slug":"analytics-two","name":"Artificial analytics fixture","categoryId":"analytics-two","isAvailable":true,"isFeatured":false,"saleType":"unit","priceCents":900,"properties":[]}'::jsonb); select private.local1_change_product_lifecycle((select id from private.products where slug='analytics-two'),1,'publish'); reset role;`)
    const product=(await owner.query("select id from private.products where slug='analytics-two'")).rows[0].id
    const visitorId=randomUUID(),visitId=randomUUID()
    for(const checkoutAttemptId of ids){
      const responses=await Promise.all(Array.from({length:3},()=>app.inject({method:'POST',url:'/api/analytics/checkout/start',payload:{visitorId,visitId,checkoutAttemptId}})))
      assert.ok(responses.every(r=>r.statusCode===204))
    }
    const order={idempotencyKey:keys[0],customer:{name:'Artificial fixture',phone:'85987654321'},fulfillment:{type:'pickup'},items:[{productId:product,saleType:'unit',quantity:1}]}
    const post=(checkoutAttemptId,material=order)=>app.inject({method:'POST',url:'/api/orders',payload:{order:material,challengeToken:'test',checkoutAttemptId}})
    const first=await post(ids[0]);assert.equal(first.statusCode,200);assert.equal(first.json().totalCents,900)
    const quota=(await owner.query('select sum(request_count)::integer n from private.local_order_rate_limits')).rows[0].n
    const replay=await post(ids[1]);assert.equal(replay.statusCode,200);assert.equal(replay.json().orderCode,first.json().orderCode)
    assert.equal((await owner.query('select sum(request_count)::integer n from private.local_order_rate_limits')).rows[0].n,quota)
    assert.equal((await post(ids[1],{...order,notes:'changed'})).statusCode,409)
    failCompletion=true
    assert.equal((await post(ids[2],{...order,idempotencyKey:keys[1]})).statusCode,200)
    const attempts=await owner.query('select attempt_hash,completed_at from private.analytics_checkout_attempts where attempt_hash=any($1::bytea[])',[hashes])
    assert.equal(attempts.rowCount,3)
    assert.equal(attempts.rows.filter(r=>r.completed_at!==null).length,1)
    assert.equal((await owner.query('select count(*)::integer n from private.orders where idempotency_key=any($1::uuid[])',[keys])).rows[0].n,2)
    assert.match(logs.join(''),/analytics_checkout_completion_failed/)
    for(const id of [...ids,visitorId,visitId,...hashes.map(h=>h.toString('hex'))])assert.ok(!logs.join('').includes(id))
  }finally{
    await app.close()
    await owner.query('delete from private.analytics_checkout_attempts where attempt_hash=any($1::bytea[])',[hashes])
    await owner.query('delete from private.audit_log where entity_id in(select id::text from private.orders where idempotency_key=any($1::uuid[])) or entity_id in(select id::text from private.products where slug=\'analytics-two\')',[keys])
    await owner.query('delete from private.orders where idempotency_key=any($1::uuid[])',[keys])
    await owner.query("delete from private.inventory where product_id in(select id from private.products where slug='analytics-two'); delete from private.products where slug='analytics-two'; delete from private.categories where id='analytics-two'; delete from private.local_order_rate_limits")
    await owner.end()
  }
})

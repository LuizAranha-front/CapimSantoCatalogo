import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, createHmac } from 'node:crypto'
import { buildApp } from '../../src/app.js'
import { createPublicOrderService } from '../../src/publicOrderService.js'
const config = { analyticsEnabled:true, analyticsHmacSecret:'artificial-checkout-analytics-secret-123456', orderAbuseHmacSecret:'artificial-orders-secret-1234567890', appOrigin:'http://localhost:5173' }
const payload = () => ({ visitorId:randomUUID(),visitId:randomUUID(),checkoutAttemptId:randomUUID() })
test('start endpoint validates exact payload, hashes IDs, returns empty 204 and sanitizes logs', async (t) => {
  const queries=[], logs=[]
  const app=await buildApp({config,database:{query:async (...args)=>{queries.push(args);return {rows:[]}},async end(){}},logger:{stream:{write:(s)=>logs.push(s)}}})
  t.after(()=>app.close())
  const body=payload()
  const post=(data)=>app.inject({method:'POST',url:'/api/analytics/checkout/start',payload:data})
  assert.equal((await post(body)).statusCode,204)
  assert.equal((await post(body)).body,'')
  assert.deepEqual(queries[0],queries[1])
  assert.deepEqual(queries[0][1][0],createHmac('sha256',config.analyticsHmacSecret).update(`checkout:${body.checkoutAttemptId}`).digest())
  for(const data of [{}, {...body,phone:'private'}, {...body,checkoutAttemptId:'invalid'}, {...body,visitId:1}, {...body,visitorId:body.visitorId+'\n'}])assert.equal((await post(data)).statusCode,400)
  assert.equal((await post({...body,extra:'x'.repeat(300)})).statusCode,413)
  assert.equal(queries.length,2)
  for(const id of Object.values(body))assert.ok(!logs.join('').includes(id))
  for(const hash of queries[0][1])assert.ok(!logs.join('').includes(hash.toString('hex')))
  assert.equal((await app.inject({method:'POST',url:'/api/analytics/checkout/complete',payload:body})).statusCode,404)
})
test('start DB failure is a safe 503 without identifiers or dependency details', async(t)=>{
  const logs=[]
  const app=await buildApp({config,database:{async query(){throw Error('private-db-secret')},async end(){}},logger:{stream:{write:s=>logs.push(s)}}})
  t.after(()=>app.close())
  const response=await app.inject({method:'POST',url:'/api/analytics/checkout/start',payload:payload()})
  assert.equal(response.statusCode,503)
  assert.doesNotMatch(response.body+logs.join(''),/private-db-secret/)
})
test('successful creation attempts completion; missing attempt and completion failure never fail order', async()=>{
  for(const outcome of ['complete','missing','failure']){
    const events=[],seen=[]
    const order={customer:{phone:'85987654321'}}
    const service=createPublicOrderService({config,turnstileVerifier:{async verify(){}},
      database:{async query(sql,values){if(sql.includes('canonical'))return {rows:[{phone:'85987654321'}]};assert.equal(values[0],order);return {rows:[{result:{rateLimited:false,replay:false,order:{orderCode:'OK'}}}]}}},
      analyticsService:{async completeCheckout(id){seen.push(id);if(outcome==='failure')throw Error('secret');return outcome==='complete'}},logAnalytics:event=>events.push(event)})
    assert.deepEqual(await service.create({order,checkoutAttemptId:'A'}),{orderCode:'OK'})
    assert.deepEqual(seen,['A'])
    assert.deepEqual(events,outcome==='missing'?[]:[outcome==='complete'?'analytics_checkout_completed':'analytics_checkout_completion_failed'])
  }
})
test('replay with another analytics ID cannot count a second completed checkout',async()=>{
  const service=createPublicOrderService({config,turnstileVerifier:{async verify(){}},database:{async query(sql){return sql.includes('canonical')?{rows:[{phone:'85987654321'}]}:{rows:[{result:{rateLimited:false,replay:true,order:{orderCode:'same'}}}]}}},analyticsService:{completeCheckout(){assert.fail('replay must not convert another attempt')}}})
  for(const checkoutAttemptId of ['A','B'])assert.deepEqual(await service.create({order:{customer:{phone:'85987654321'}},checkoutAttemptId}),{orderCode:'same'})
})
test('challenge, quota, inventory, material conflict and DB failures never complete analytics',async()=>{
  for(const failure of ['challenge','quota','INSUFFICIENT_STOCK','IDEMPOTENCY_KEY_REUSED','INVALID_PAYLOAD','db']){
    const service=createPublicOrderService({config,turnstileVerifier:{async verify(){if(failure==='challenge')throw Error('challenge')}},database:{async query(sql){if(sql.includes('canonical'))return {rows:[{phone:'85987654321'}]};if(failure==='quota')return {rows:[{result:{rateLimited:true}}]};throw Error(failure)}},analyticsService:{completeCheckout(){assert.fail('failed order cannot complete')}}})
    await assert.rejects(service.create({order:{customer:{phone:'85987654321'}},checkoutAttemptId:'A'}))
  }
})

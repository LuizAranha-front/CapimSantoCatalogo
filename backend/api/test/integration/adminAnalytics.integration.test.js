import test from 'node:test'
import assert from 'node:assert/strict'
import argon2 from 'argon2'
import pg from 'pg'
import { buildApp } from '../../src/app.js'
import { loadApiConfig } from '../../src/config.js'

test('real admin analytics requires session, returns aggregates only and rejects inactive/revoked sessions', async t => {
  if (!process.env.TEST_DATABASE_URL) return t.skip('TEST_DATABASE_URL required')
  const owner = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 })
  const config = loadApiConfig(process.env)
  const email='analytics-admin@example.test', password='Artificial analytics test password'
  let app
  try {
    const hash=await argon2.hash(password,{type:argon2.argon2id,memoryCost:19456,timeCost:2,parallelism:1})
    await owner.query('insert into private.local_admin_identities(email,password_hash) values($1,$2)',[email,hash])
    app=await buildApp({config,logger:false})
    assert.equal((await app.inject('/api/admin/analytics')).statusCode,401)
    const login=await app.inject({method:'POST',url:'/api/admin/session',headers:{origin:config.appOrigin},payload:{email,password}})
    assert.equal(login.statusCode,200)
    const cookie=login.headers['set-cookie'].map(s=>s.split(';',1)[0]).join('; ')
    const response=await app.inject({url:'/api/admin/analytics',headers:{cookie}})
    assert.equal(response.statusCode,200)
    assert.equal(response.headers['cache-control'],'no-store')
    assert.equal(response.json().timezone,'America/Fortaleza')
    assert.deepEqual(Object.keys(response.json().periods).sort(),['last30Days','last7Days','today'])
    assert.doesNotMatch(response.body,/visitor_hash|visit_hash|attempt_hash|password|phone|email|customer|orderId/)
    await owner.query('update private.local_admin_identities set is_active=false where email=$1',[email])
    assert.equal((await app.inject({url:'/api/admin/analytics',headers:{cookie}})).statusCode,403)
    await owner.query('update private.local_admin_identities set is_active=true where email=$1',[email])
    assert.equal((await app.inject({method:'DELETE',url:'/api/admin/session',headers:{cookie,origin:config.appOrigin,'x-csrf-token':login.json().csrfToken}})).statusCode,200)
    assert.equal((await app.inject({url:'/api/admin/analytics',headers:{cookie}})).statusCode,401)
    assert.equal((await app.inject('/api/analytics/summary')).statusCode,404)
  } finally {
    if(app)await app.close()
    await owner.query('delete from private.local_admin_identities where email=$1',[email])
    await owner.end()
  }
})

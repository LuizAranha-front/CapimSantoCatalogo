import test from 'node:test'
import assert from 'node:assert/strict'
import argon2 from 'argon2'
import pg from 'pg'
import { buildApp } from '../../src/app.js'
import { loadApiConfig } from '../../src/config.js'
import { createDatabase } from '../../src/database.js'

const EMAIL='local4-api@example.test', PASSWORD='LOCAL-4 integration password'
const cookieHeader=(values)=>values.map((value)=>value.split(';',1)[0]).join('; ')

test('real authenticated API executes admin catalog use cases with actor audit',async(t)=>{
  if(!process.env.TEST_DATABASE_URL)return t.skip('TEST_DATABASE_URL is required')
  const admin=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL,max:1})
  const config=loadApiConfig(process.env); let app
  try{
    const hash=await argon2.hash(PASSWORD,{type:argon2.argon2id,memoryCost:19456,timeCost:2,parallelism:1})
    await admin.query('set role catalog_owner')
    await admin.query('insert into private.local_admin_identities(email,password_hash) values($1,$2)',[EMAIL,hash])
    await admin.query('reset role')
    app=await buildApp({config,database:createDatabase(config),logger:false})
    assert.equal((await app.inject('/api/admin/catalog')).statusCode,401)
    const login=await app.inject({method:'POST',url:'/api/admin/session',headers:{origin:config.appOrigin},payload:{email:EMAIL,password:PASSWORD}})
    assert.equal(login.statusCode,200)
    const cookie=cookieHeader(login.headers['set-cookie']), csrf=login.json().csrfToken
    const headers={origin:config.appOrigin,cookie,'x-csrf-token':csrf}
    const read=await app.inject({url:'/api/admin/catalog',headers:{cookie}}); assert.equal(read.statusCode,200)
    const category=await app.inject({method:'POST',url:'/api/admin/categories',headers,payload:{name:'LOCAL-4 API'}}); assert.equal(category.statusCode,200)
    const created=await app.inject({method:'POST',url:'/api/admin/products',headers,payload:{slug:'local-4-api',name:'LOCAL-4 API',categoryId:'local-4-api',isAvailable:true,isFeatured:false,saleType:'unit',priceCents:1200,imagePrimary:null,shortDescription:null,description:null,usageSuggestion:null,properties:[],cautions:null,ingredients:null,glutenStatement:null}})
    assert.equal(created.statusCode,200); const id=created.json().product.id
    const updated=await app.inject({method:'PATCH',url:`/api/admin/products/${id}`,headers,payload:{expectedVersion:1,patch:{name:'LOCAL-4 API Updated'}}}); assert.equal(updated.json().product.version,2)
    const stale=await app.inject({method:'PATCH',url:`/api/admin/products/${id}`,headers,payload:{expectedVersion:1,patch:{name:'stale'}}}); assert.equal(stale.statusCode,409); assert.equal(stale.json().error.code,'STALE_PRODUCT_VERSION')
    const lifecycle=await app.inject({method:'POST',url:`/api/admin/products/${id}/lifecycle`,headers,payload:{expectedVersion:2,action:'publish'}}); assert.equal(lifecycle.json().product.status,'active')
    const inventory=await app.inject({method:'PATCH',url:`/api/admin/products/${id}/inventory`,headers,payload:{expectedVersion:1,trackingMode:'tracked',availableQuantity:4}}); assert.equal(inventory.json().availableQuantity,4)
    const audit=await admin.query("select count(*)::int count,bool_and(a.actor_user_id=i.id) actors from private.audit_log a cross join private.local_admin_identities i where i.email=$1 and a.entity_id in ('local-4-api',$2)",[EMAIL,String(id)])
    assert.deepEqual(audit.rows,[{count:5,actors:true}])
    const badCsrf=await app.inject({method:'POST',url:'/api/admin/categories',headers:{...headers,'x-csrf-token':'bad'},payload:{name:'Forbidden'}}); assert.equal(badCsrf.statusCode,403)
    await admin.query('set role catalog_owner'); await admin.query('update private.local_admin_identities set is_active=false where email=$1',[EMAIL]); await admin.query('reset role')
    const inactive=await app.inject({url:'/api/admin/catalog',headers:{cookie}}); assert.equal(inactive.statusCode,403); assert.equal(inactive.json().error.code,'ACTIVE_ADMIN_REQUIRED')
  }finally{
    if(app)await app.close()
    await admin.query('reset role').catch(()=>{})
    await admin.query("delete from private.audit_log where entity_id in ('local-4-api',(select id::text from private.products where slug='local-4-api'))").catch(()=>{})
    await admin.query("delete from private.inventory where product_id in (select id from private.products where slug='local-4-api')").catch(()=>{})
    await admin.query("delete from private.products where slug='local-4-api'").catch(()=>{})
    await admin.query("delete from private.categories where id='local-4-api'").catch(()=>{})
    await admin.query('delete from private.local_admin_identities where email=$1',[EMAIL]).catch(()=>{})
    await admin.end()
  }
})

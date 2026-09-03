import test from 'node:test'
import assert from 'node:assert/strict'
import { createAdminCatalogService } from '../../src/adminCatalogService.js'

test('admin catalog service uses prepared values and narrow SQL entry points',async()=>{
  const calls=[]; const database={query:async(sql,values)=>{calls.push({sql,values});return{rows:[{result:{ok:true}}]}}}
  const service=createAdminCatalogService(database)
  await service.read('actor'); await service.createCategory('actor','Tea'); await service.updateProduct('actor',2,3,{name:'New'}); await service.lifecycle('actor',2,4,'archive'); await service.inventory('actor',2,1,'tracked',5)
  assert.equal(calls.length,5); assert.ok(calls.every(({sql})=>sql.includes('$1')&&!sql.includes('private.')))
  assert.deepEqual(calls[2].values,['actor',2,3,{name:'New'}])
})

test('admin catalog service maps stale and constraints without leaking DB details',async()=>{
  const stale=createAdminCatalogService({query:async()=>{throw Object.assign(new Error('STALE_PRODUCT_VERSION'),{code:'40001'})}})
  await assert.rejects(stale.updateProduct('a',1,1,{name:'x'}),(error)=>error.code==='STALE_PRODUCT_VERSION'&&error.statusCode===409)
  const invalid=createAdminCatalogService({query:async()=>{throw Object.assign(new Error('secret constraint'),{code:'23514'})}})
  await assert.rejects(invalid.inventory('a',1,1,'tracked',-1),(error)=>error.code==='INVALID_INVENTORY_DATA'&&!error.message.includes('secret'))
})

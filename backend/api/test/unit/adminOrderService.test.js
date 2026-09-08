import test from 'node:test'
import assert from 'node:assert/strict'
import { createAdminOrderService } from '../../src/adminOrderService.js'

test('admin order service uses narrow parameterized entry points', async()=>{const calls=[];const service=createAdminOrderService({query:async(sql,values)=>{calls.push({sql,values});return{rows:[{result:{ok:true}}]}}});const actor='94000000-0000-0000-0000-000000000001';await service.list(actor,{status:null,limit:25,offset:0,view:'active',dateFrom:null,dateTo:null});await service.detail(actor,7);await service.transition(actor,7,1,'confirm');assert.equal(calls.length,3);assert.ok(calls.every(c=>c.sql.includes('api.local6_admin_')));assert.deepEqual(calls[2].values,[actor,7,1,'confirm'])})
test('admin order service maps stable domain errors without DB details',async()=>{const service=createAdminOrderService({query:async()=>{throw Object.assign(new Error('ORDER_STALE'),{detail:'private.orders secret'})}});await assert.rejects(service.transition('a',1,1,'confirm'),e=>e.code==='ORDER_STALE'&&e.statusCode===409&&!e.message.includes('private'))})

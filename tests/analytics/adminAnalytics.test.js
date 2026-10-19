import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mapAdminAnalytics, formatAnalyticsRate, getAnalyticsRows, ANALYTICS_PERIODS } from '../../src/domain/adminAnalytics.js'
import { createHttpAdminAnalyticsRepository } from '../../src/repositories/httpAdminAnalyticsRepository.js'
import { createAdminAnalyticsComposition } from '../../src/composition/createAdminAnalyticsComposition.js'
import { createAdminAnalyticsController } from '../../src/services/adminAnalyticsController.js'
import { getSafeAdminReturnPath, getAdminAuthFlow, ADMIN_AUTH_FLOW } from '../../src/domain/adminAuthFlow.js'
import { getAdminNavigationSection } from '../../src/domain/adminNavigation.js'

const snapshot=(visits=0)=>({timezone:'America/Fortaleza',generatedAt:'2026-10-19T15:00:00Z',periods:
  Object.fromEntries(ANALYTICS_PERIODS.map(({key})=>[key,{from:'2026-10-19T03:00:00Z',to:'2026-10-19T15:00:00Z',
    traffic:{visits,uniqueVisitors:visits?1:0},checkout:{started:0,inProgress:0,abandoned:0,completed:0,terminalConversionRate:null,terminalAbandonmentRate:null}}]))})

test('analytics repository sends credentialed no-store GET and projects only aggregates',async()=>{
  const data=snapshot(3);data.phone='private';data.periods.today.traffic.visitor_hash='private'
  const repo=createHttpAdminAnalyticsRepository({apiBaseUrl:'http://api',fetchImpl:async(url,options)=>{
    assert.equal(url,'http://api/api/admin/analytics');assert.equal(options.method,'GET');assert.equal(options.credentials,'include');assert.equal(options.cache,'no-store');assert.ok(options.signal)
    return {ok:true,json:async()=>data}
  }})
  assert.deepEqual(await repo.read(),snapshot(3))
})
test('analytics repository safely classifies transport, authorization, backend and JSON errors',async()=>{
  for(const [fetchImpl,code] of [
    [async()=>{throw Error('private')},'TRANSPORT_ERROR'],
    [async()=>({ok:false,status:401}),'AUTH_REQUIRED'],[async()=>({ok:false,status:403}),'AUTH_REQUIRED'],
    [async()=>({ok:false,status:503}),'BACKEND_ERROR'],
    [async()=>({ok:true,json:async()=>{throw Error('private')}}),'MALFORMED_RESPONSE'],
  ])await assert.rejects(createHttpAdminAnalyticsRepository({apiBaseUrl:'http://api',fetchImpl}).read(),{code})
})
test('analytics mapper rejects invalid counts, rates, totals, timezone and missing periods',()=>{
  for(const mutate of [d=>d.periods.today.traffic.visits=-1,d=>d.periods.today.traffic.uniqueVisitors=2,
    d=>d.periods.today.checkout.started=1,d=>d.periods.today.checkout.terminalConversionRate=0,
    d=>d.timezone='UTC',d=>delete d.periods.last7Days,d=>d.generatedAt='bad']) {
    const data=snapshot();mutate(data);assert.throws(()=>mapAdminAnalytics(data),{code:'MALFORMED_RESPONSE'})
  }
})
test('rates distinguish no terminal base from zero percent and labels distinguish commercial lifecycle',()=>{
  assert.equal(formatAnalyticsRate(null),'Sem base');assert.equal(formatAnalyticsRate(0),'0%');assert.equal(formatAnalyticsRate(.75),'75%')
  const rows=getAnalyticsRows(snapshot().periods.today)
  assert.ok(rows.some(([name])=>name==='Checkout concluído / pedido enviado'))
  assert.ok(rows.some(([name])=>name.includes('aproximado')))
  assert.ok(rows.some(([name])=>name==='Em andamento'))
  assert.deepEqual(ANALYTICS_PERIODS.map(p=>p.key),['today','last7Days','last30Days'])
})
test('legacy/default composition is unavailable without HTTP while HTTP composes repository',async()=>{
  let calls=0;const fetchImpl=async()=>{calls++;return {ok:true,json:async()=>snapshot()}}
  for(const env of [{},{VITE_BACKEND_DRIVER:'supabase'}])await assert.rejects(createAdminAnalyticsComposition({env,fetchImpl}).read(),{code:'UNAVAILABLE_DRIVER'})
  assert.equal(calls,0)
  await createAdminAnalyticsComposition({env:{VITE_BACKEND_DRIVER:'http',VITE_API_BASE_URL:'http://api',VITE_TURNSTILE_SITE_KEY:'test'},fetchImpl}).read()
  assert.equal(calls,1)
})
test('controller handles loading, empty, ready and failed refresh without stale private snapshot',async()=>{
  let data=snapshot(),fail=false;const states=[]
  const c=createAdminAnalyticsController({loadRepository:()=>({read:async()=>{if(fail)throw Error('failure');return data}})})
  const unsubscribe=c.subscribe(s=>states.push(s.status))
  await c.load();assert.equal(c.getState().status,'empty')
  data=snapshot(3);await c.load();assert.equal(c.getState().status,'ready')
  fail=true;await c.load();assert.equal(c.getState().status,'error');assert.equal(c.getState().data,null)
  fail=false;await c.load();assert.equal(c.getState().status,'ready');assert.ok(states.includes('loading'));unsubscribe()
})
test('controller cancellation and competing refresh ignore obsolete results',async()=>{
  const pending=[];const c=createAdminAnalyticsController({loadRepository:()=>({read:()=>new Promise(resolve=>pending.push(resolve))})})
  const first=c.load();await Promise.resolve();c.cancelPending();pending[0](snapshot(9));await first;assert.equal(c.getState().data,null)
  const second=c.load();await Promise.resolve();const third=c.load();await Promise.resolve();pending[2](snapshot(3));await third;pending[1](snapshot(8));await second
  assert.equal(c.getState().data.periods.today.traffic.visits,3)
})
test('controller exposes unavailable environment rather than fake zero data',async()=>{
  const c=createAdminAnalyticsController({loadRepository:()=>createAdminAnalyticsComposition({env:{}})})
  await c.load();assert.equal(c.getState().status,'unavailable');assert.equal(c.getState().data,null)
})
test('analytics navigation and login return use existing guarded route',()=>{
  assert.equal(getSafeAdminReturnPath('/admin/analytics'),'/admin/analytics')
  assert.equal(getSafeAdminReturnPath('/admin/analytics/unsafe'),'/admin/products')
  assert.equal(getAdminNavigationSection('/admin/analytics'),'analytics')
  assert.equal(getAdminAuthFlow({authAvailable:true,isConfigured:true,isReady:true,isAuthenticated:false}),ADMIN_AUTH_FLOW.LOGIN)
  const source=readFileSync(new URL('../../src/App.jsx',import.meta.url),'utf8')
  const guarded=source.slice(source.indexOf('<Route element={<AdminRouteGuard />}>'),source.indexOf('</Route>',source.indexOf('<Route element={<AdminRouteGuard />}>')))
  assert.match(guarded,/path="\/admin\/analytics"/)
})
test('analytics page keeps aggregate logic out of UI and renders explicit loading/error/empty states',()=>{
  const source=readFileSync(new URL('../../src/pages/admin/AdminAnalyticsPage.jsx',import.meta.url),'utf8')
  assert.match(source,/createAdminAnalyticsController/);assert.match(source,/getAnalyticsRows/)
  assert.match(source,/Carregando métricas/);assert.match(source,/Nenhuma atividade/);assert.match(source,/Tentar novamente/)
  assert.match(source,/America\/Fortaleza/);assert.match(source,/ANALYTICS_PERIODS.map/)
  assert.doesNotMatch(source,/supabase|private\.|\.from\(|fetch\(/)
})

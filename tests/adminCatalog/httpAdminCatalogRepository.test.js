import test from 'node:test'
import assert from 'node:assert/strict'
import { HttpAdminCatalogRepository } from '../../src/repositories/httpAdminCatalogRepository.js'
import { createAdminCatalogRepositoryLoader } from '../../src/repositories/index.js'

const category = { id:'tea',name:'Tea',sortOrder:0,version:1,createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z' }
const product = { id:1,sku:'CS-00001',slug:'tea',name:'Tea',categoryId:'tea',status:'draft',isAvailable:true,isFeatured:false,saleType:'unit',pricePolicy:{mode:'per_unit',priceCents:900,currency:'BRL'},bulkConfig:null,unitConfig:null,imagePrimary:null,shortDescription:null,description:null,usageSuggestion:null,properties:[],cautions:null,ingredients:null,glutenStatement:null,sortOrder:null,version:1,createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z' }
const inventory = { productId:1,trackingMode:'untracked',availableQuantity:null,stockUnit:'unit',version:1,updatedAt:'2026-01-01T00:00:00Z' }
const response = (body,status=200) => ({ ok:status<400,status,json:async()=>body })

test('HTTP admin read coalesces categories/products into one credentialed request', async () => {
  const calls=[]
  const repository=new HttpAdminCatalogRepository({apiBaseUrl:'http://127.0.0.1:3100',fetchImpl:async(...args)=>{calls.push(args);return response({categories:[category],products:[{product,inventory}]})}})
  const [categories,products]=await Promise.all([repository.listCategories(),repository.listProducts()])
  assert.equal(calls.length,1)
  assert.equal(calls[0][0],'http://127.0.0.1:3100/api/admin/catalog')
  assert.equal(calls[0][1].credentials,'include')
  assert.equal(categories[0].id,'tea'); assert.equal(products[0].product.id,1)
})

test('HTTP admin writes preserve use-case routes, CSRF and exact inputs', async () => {
  const calls=[]
  const fetchImpl=async(url,options)=>{calls.push({url,options}); if(url.endsWith('/categories')) return response({id:'herbs',name:'Herbs',sortOrder:1,version:1}); if(url.endsWith('/lifecycle')) return response({product:{...product,status:'active',version:2},inventory}); return response({product:{id:1,sku:'CS-00001',status:'draft',saleType:'unit',pricePolicy:product.pricePolicy,version:1},inventory})}
  const repository=new HttpAdminCatalogRepository({apiBaseUrl:'http://127.0.0.1:3100',fetchImpl,readCsrfToken:()=> 'csrf-value'})
  await repository.createCategory('Herbs')
  await repository.createProduct({...product})
  await repository.changeProductLifecycle(1,1,'publish')
  assert.equal(calls.length,3)
  assert.ok(calls.every(({options})=>options.credentials==='include'&&options.headers['X-CSRF-Token']==='csrf-value'))
  assert.deepEqual(JSON.parse(calls[0].options.body),{name:'Herbs'})
  assert.equal(Object.hasOwn(JSON.parse(calls[1].options.body),'pricePolicy'),false)
})

test('HTTP admin maps domain error and never retries uncertain mutation', async () => {
  let calls=0
  const repository=new HttpAdminCatalogRepository({apiBaseUrl:'http://127.0.0.1:3100',readCsrfToken:()=> 'csrf',fetchImpl:async()=>{calls++;return response({error:{code:'STALE_PRODUCT_VERSION'}},409)}})
  await assert.rejects(repository.updateProduct(1,1,{name:'New'}),(error)=>error.code==='STALE_PRODUCT_VERSION'&&error.technical.status===409)
  assert.equal(calls,1)
})

test('admin catalog composition selects HTTP explicitly and Supabase otherwise', async () => {
  const http=await createAdminCatalogRepositoryLoader({VITE_BACKEND_DRIVER:'http',VITE_API_BASE_URL:'http://127.0.0.1:3100',VITE_TURNSTILE_SITE_KEY:'test-site-key'})()
  assert.ok(http instanceof HttpAdminCatalogRepository)
  const source=(await import('node:fs/promises')).readFile
  const text=await source(new URL('../../src/repositories/index.js',import.meta.url),'utf8')
  assert.match(text,/driver === 'http'/); assert.match(text,/createSupabaseAdminCatalogRepository/)
  assert.match(text,/createHttpOrderRepository/); assert.match(text,/HTTP_ADMIN_ORDERS_NOT_IMPLEMENTED/)
})

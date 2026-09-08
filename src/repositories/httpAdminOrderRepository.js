import { mapAdminOrderDetail, mapAdminOrderLifecycleResult, mapAdminOrderListResponse, AdminOrderMappingError } from '../domain/adminOrderMapper.js'
import { getAdminOrderDateRangeError } from '../domain/adminOrderListQuery.js'
import { AdminOrderRepositoryError } from './supabaseAdminOrderRepository.js'

const STATUSES=new Set(['pending','confirmed','cancelled','completed']), VIEWS=new Set(['all','active','history']), ACTIONS=new Set(['confirm','cancel','complete'])
function defaultFetch(...args){return globalThis.fetch(...args)}
function csrf(){if(typeof document==='undefined')return null;return document.cookie.split('; ').find(p=>p.startsWith('capim_admin_csrf='))?.slice(17)??null}
function error(code,status=0){return new AdminOrderRepositoryError(code, code==='ADMIN_ORDER_TRANSPORT_ERROR'?'Não foi possível acessar os pedidos administrativos.':'Não foi possível processar o pedido administrativo.',{status})}

export class HttpAdminOrderRepository {
  constructor({apiBaseUrl,fetchImpl=defaultFetch,readCsrfToken=csrf}){this.baseUrl=`${apiBaseUrl}/api/admin/orders`;this.fetchImpl=fetchImpl;this.readCsrfToken=readCsrfToken}
  async request(path,{method='GET',body}={}){const headers={Accept:'application/json'};if(body!==undefined)headers['Content-Type']='application/json';if(method!=='GET'){const token=this.readCsrfToken();if(token)headers['X-CSRF-Token']=token}let response;try{response=await this.fetchImpl(`${this.baseUrl}${path}`,{method,credentials:'include',headers,...(body===undefined?{}:{body:JSON.stringify(body)})})}catch{throw error('ADMIN_ORDER_TRANSPORT_ERROR')}let payload;try{payload=await response.json()}catch{throw error('MALFORMED_RESPONSE',response.status)}if(!response.ok){const code=payload?.error?.code??'ADMIN_ORDER_BACKEND_ERROR';throw error(code,response.status)}return payload}
  async listOrders({status=null,limit=25,offset=0,view='all',dateFrom=null,dateTo=null}={}){if(status!==null&&!STATUSES.has(status)||!VIEWS.has(view)||getAdminOrderDateRangeError(dateFrom,dateTo)||!Number.isSafeInteger(limit)||limit<1||limit>100||!Number.isSafeInteger(offset)||offset<0)throw error('INVALID_ORDER_INPUT');const q=new URLSearchParams({limit:String(limit),offset:String(offset),view});if(status)q.set('status',status);if(dateFrom)q.set('dateFrom',dateFrom);if(dateTo)q.set('dateTo',dateTo);try{return mapAdminOrderListResponse(await this.request(`?${q}`))}catch(e){if(e instanceof AdminOrderMappingError)throw error('MALFORMED_RESPONSE');throw e}}
  async getOrder(id){if(!Number.isSafeInteger(id)||id<1)throw error('INVALID_ORDER_INPUT');try{return mapAdminOrderDetail(await this.request(`/${id}`))}catch(e){if(e instanceof AdminOrderMappingError)throw error('MALFORMED_RESPONSE');throw e}}
  async changeLifecycle(id,expectedVersion,action){if(!Number.isSafeInteger(id)||id<1||!Number.isSafeInteger(expectedVersion)||expectedVersion<1||!ACTIONS.has(action))throw error('INVALID_ORDER_INPUT');try{return mapAdminOrderLifecycleResult(await this.request(`/${id}/lifecycle`,{method:'POST',body:{expectedVersion,action}}))}catch(e){if(e instanceof AdminOrderMappingError)throw error('MALFORMED_RESPONSE');throw e}}
}
export function createHttpAdminOrderRepository(options){return new HttpAdminOrderRepository(options)}

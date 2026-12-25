/// <reference types="vite/client" />
export const mode = import.meta.env.VITE_STUDYNOVA_MODE || (import.meta.env.MODE==='localdb'?'local':import.meta.env.MODE==='demo'?'demo':'server')
export const live = mode !== 'demo'
const base = import.meta.env.VITE_API_BASE || '/api/v1'
if (!/^\/(?!\/)/.test(base) || base.includes('\\')) throw Error('Use a same-origin API path')
export class ApiError extends Error {
  constructor(public status:number,message:string){super(message)}
}
let expectedAccount=''
export function bindAccount(account:string){expectedAccount=account}
let refreshing: Promise<Response> | undefined
export async function request(path: string, method='GET', data?: unknown, retry=true): Promise<Response> {
  const pdf = data instanceof File
  const res = await fetch(base+path, {
    method, credentials:'same-origin', redirect:'error',
    headers:{'X-StudyNova':'1','X-Study-Account':expectedAccount,'Content-Type':pdf?'application/pdf':'application/json'},
    body:pdf?data:JSON.stringify(data)
  })
  if (res.status===401 && retry && mode==='server' && (!path.startsWith('/auth/') || ['/auth/google/link','/auth/google/unlink','/auth/change-password'].includes(path))) {
    try {
      await (refreshing ??= request('/auth/refresh','POST',{},false).finally(()=>{refreshing=undefined}))
    } catch (error) {
      if(error instanceof ApiError && error.status===401)window.dispatchEvent(new Event('signed-out'))
      throw error
    }
    return request(path,method,data,false)
  }
  if (!res.ok) {
    const err=await res.json().catch(()=>null)
    throw new ApiError(res.status,typeof err?.detail==='string'?err.detail:'Request failed ('+res.status+')')
  }
  return res
}
export async function api<T>(path:string,method='GET',body?:unknown):Promise<T>{
  const response=await request(path,method,body)
  return response.status===204?undefined as T:response.json()
}
export async function chat(body:unknown,onText:(t:string)=>void){
  const res=await request('/chat','POST',body)
  if (!res.body) throw Error('Streaming unavailable')
  const reader=res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer='',content=''
  while(true){
    const {value,done}=await reader.read()
    if(done) throw Error('Response interrupted')
    buffer+=value
    const frames=buffer.split('\n\n')
    buffer=frames.pop()!
    for(const frame of frames){
      if(!frame.startsWith('data: ')) continue
      const event=JSON.parse(frame.slice(6))
      if(event.error) throw Error(event.error)
      if(event.done) return content
      content+=event.text
      onText(content)
    }
  }
}

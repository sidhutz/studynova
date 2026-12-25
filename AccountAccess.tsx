import React, { useEffect, useState } from 'react'
import { BookOpen, Sparkles, GraduationCap, Layers, Orbit } from 'lucide-react'
import { api } from './api'

type Methods = { password:boolean; google:boolean; googleEnabled:boolean }
const actions = {
  login:'Sign in', register:'Create account', verify:'Verify email',
  resend:'Resend verification code', forgot:'Forgot password', reset:'Reset password'
}
type Action = keyof typeof actions
const field = 'w-full rounded-md border border-slate-300 bg-transparent px-3 py-2 text-sm'
const primary = 'rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50'
const secondary = 'rounded-md border px-3 py-2 text-sm disabled:opacity-50'

export function googleNotice(hash:string) {
  switch (hash) {
    case '#google=cancelled': return 'Google sign-in was cancelled.'
    case '#google=existing': return 'Use your original sign-in method, then link Google in Settings.'
    case '#google=mismatch': return 'Sign in again and select the Google account matching your email.'
    case '#google=unavailable': return 'Google sign-in is temporarily unavailable.'
    case '#google=failed': return 'Google verification failed or expired. Please try again.'
    default: return ''
  }
}

export function authorizationUrl(value:string) {
  const url = new URL(value)
  if (url.origin !== 'https://accounts.google.com' || url.pathname !== '/o/oauth2/v2/auth' ||
      url.username || url.password || url.hash ||
      url.searchParams.getAll('redirect_uri').length !== 1 ||
      url.searchParams.get('redirect_uri') !== location.origin+'/api/v1/auth/google/callback') {
    throw Error('Unexpected sign-in destination')
  }
  return url.href
}

async function googleStart(password?:string) {
  const linking = password !== undefined
  const result = await api<{url:string}>(linking?'/auth/google/link':'/auth/google/start',
    'POST',linking?{password}:{})
  window.location.assign(authorizationUrl(result.url))
}

export function StudyWelcome({children}:{children:React.ReactNode}){
  return <main className="nova-welcome">
    <div className="nova-panel">
      <aside>
        <div className="nova-brand"><span><BookOpen size={23}/></span>StudyNova <b>AI</b></div>
        <div className="nova-orbit" aria-hidden="true">
          <i/><i/><i/><strong><GraduationCap size={60} strokeWidth={1.6}/></strong>
          <Sparkles/><Layers/><Orbit/>
        </div>
        <div className="nova-copy">
          <h2>Your study space,<br/>all in one place.</h2>
          <p>Turn your notes into flashcards, practise with quizzes and ask your AI tutor for help.</p>
        </div>
      </aside>
      <section className="min-w-0 space-y-5">{children}</section>
    </div>
  </main>
}

export function SignIn({google,notice,offline=false}:{google:boolean;notice:string;offline?:boolean}) {
  const [action,choose] = useState<Action>('login')
  const [message,show] = useState(notice)
  const [pending,busy] = useState(false)
  const usesCode = action==='reset'||action==='verify'
  const password = action==='login'||action==='register'||action==='reset'
  async function run(operation:()=>Promise<void>){
    if(pending)return
    busy(true)
    show('')
    try { await operation() }
    catch(e){ show(e instanceof Error?e.message:'Sign-in failed') }
    finally { busy(false) }
  }
  return <>
    {(action==='login'||action==='register')&&<>
      <div><h1 className="text-[28px] font-bold tracking-tight">{action==='login'?'Welcome back':'Create your account'}</h1>
        <p className="mt-1 text-sm text-slate-500">{action==='login'?'Sign in to pick up where you left off.':'Set up your personal study space.'}</p>
      </div>
      <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
        {(['login','register'] as const).map(item=><button key={item} type="button" disabled={pending}
          aria-pressed={action===item} onClick={()=>{choose(item);show('')}}
          className={'flex-1 rounded-md py-2 text-sm font-medium '+(action===item?'bg-white text-indigo-700 shadow-sm':'text-slate-600')}>
          {item==='login'?'Sign in':'Sign up'}
        </button>)}
      </div>
      <button className="nova-google" disabled={pending||!google||offline} onClick={()=>void run(()=>googleStart())}>
        <span aria-hidden="true">G</span>
        {action==='login'?'Continue with Google':'Sign up with Google'}
      </button>
      <p className="text-center text-sm text-slate-600">{offline?'Sign-in server unavailable. Connect the backend to continue.':
        !google?'Google sign-in is not configured. Use email below.':
        action==='register'?'Choose a Google account, then create your study profile.':'New here? Your first Google sign-in creates your account.'}</p>
    </>}
    {!offline&&<details open={action!=='login'&&action!=='register'} className="text-sm">
      <summary className="cursor-pointer text-center text-indigo-700 mb-3">Use email instead</summary>
    <form key={action} className="grid gap-3" onSubmit={e=>{
      e.preventDefault()
      const body=Object.fromEntries(new FormData(e.currentTarget))
      void run(async()=>{
        await api('/auth/'+action,'POST',body)
        if(action==='login'){ location.reload(); return }
        if(action==='register'||action==='forgot'||action==='resend'){
          show('Check your email for a code if the address is eligible.')
          choose(action==='forgot'?'reset':'verify')
        }else{
          show('Sign in to continue.')
          choose('login')
        }
      })
    }}>
      <select className={field} aria-label="Account action" disabled={pending} value={action}
        onChange={e=>{choose(e.target.value as Action);show('')}}>
        {Object.entries(actions).map(([key,label])=><option value={key} key={key}>{label}</option>)}
      </select>
      {usesCode?<input className={field} required name="code" autoComplete="one-time-code" placeholder="Email code" aria-label="Email code"/>:
        <input className={field} required name="email" type="email" autoComplete="username" placeholder="Email" aria-label="Email"/>}
      {password&&<input className={field} required minLength={12} maxLength={128} name="password" type="password"
        autoComplete={action==='login'?'current-password':'new-password'} aria-label="Password" placeholder="Password (12+ characters)"/>}
      <button disabled={pending} className={primary}>Continue</button>
    </form>
    </details>}
    {message&&<p role="status" className="text-sm">{message}</p>}
  </>
}

export function AccountSettings({canLeave,changed}:{canLeave:()=>boolean;changed:()=>void}){
  const [methods,setMethods]=useState<Methods>()
  const [action,select]=useState<'link'|'unlink'|'change-password'|'delete'|null>(null)
  const [message,show]=useState('')
  const [pending,busy]=useState(false)
  async function refresh(){
    setMethods(await api<Methods>('/users/methods'))
  }
  useEffect(()=>{refresh().catch(()=>show('Could not load sign-in methods.'))},[])
  async function run(fn:()=>Promise<void>){
    if(pending)return
    if(!canLeave()){show('Resolve unsaved changes first.');return}
    busy(true)
    show('')
    try{await fn()}catch(e){show(e instanceof Error?e.message:'Account update failed')}
    finally{busy(false)}
  }
  return <section className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-4">
    <h2 className="font-medium">Account security</h2>
    {methods&&<>
      <p className="text-sm">{[methods.password?'Email and password':'',methods.google?'Google linked':''].filter(Boolean).join(' · ')}</p>
      <div className="flex flex-wrap gap-2">
        {methods.password&&<button disabled={pending} className={secondary} onClick={()=>select('change-password')}>Change password</button>}
        {methods.password&&(methods.google||methods.googleEnabled)&&<button disabled={pending} className={secondary}
          onClick={()=>select(methods.google?'unlink':'link')}>{methods.google?'Unlink Google':'Link Google'}</button>}
        <button disabled={pending} className={secondary+' text-red-600'} onClick={()=>select('delete')}>Delete account</button>
      </div>
      {action&&<form key={action} className="grid gap-3 text-sm" onSubmit={e=>{
        e.preventDefault()
        const form=e.currentTarget
        const body=Object.fromEntries(new FormData(form))
        void run(async()=>{
          if(action==='link'){await googleStart(String(body.password));return}
          if(action==='delete'){
            if(!window.confirm('Permanently delete this account and all stored study data?'))return
            await api('/users/me','DELETE',body)
            location.reload()
            return
          }
          await api(action==='unlink'?'/auth/google/unlink':'/auth/change-password','POST',body)
          form.reset()
          select(null)
          await refresh()
          changed()
          show('Account updated. Other sessions were signed out.')
        })
      }}>
        {action==='link'&&<p>Confirm your password, then choose the Google account with the same email.</p>}
        {action==='delete'&&<p>This permanently removes your workspace. Export your data before continuing.</p>}
        {methods.password?<input className={field} required name="password" type="password" minLength={12} maxLength={128}
          autoComplete="current-password" aria-label="Current password" placeholder="Current password"/>:
          <><button type="button" className={secondary} disabled={pending} onClick={()=>void run(async()=>{
            await api('/users/deletion-code','POST',{})
            show('Check your email for the deletion code.')
          })}>Send deletion code</button>
          <input className={field} required name="code" autoComplete="one-time-code" placeholder="Email code" aria-label="Email code"/></>}
        {action==='change-password'&&<input className={field} required name="new_password" type="password" minLength={12}
          maxLength={128} autoComplete="new-password" placeholder="New password" aria-label="New password"/>}
        <div className="flex gap-2">
          <button disabled={pending} className={primary}>{action==='delete'?'Confirm deletion':'Continue'}</button>
          <button disabled={pending} type="button" className={secondary} onClick={()=>{select(null);show('')}}>Cancel</button>
        </div>
      </form>}
    </>}
    {message&&<p role="status" className="text-sm">{message}</p>}
  </section>
}


export function ProfileSetup(){
  const [pending,busy]=useState(false)
  const [error,show]=useState('')
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(pending)return
    const fields=Object.fromEntries(new FormData(e.currentTarget))
    busy(true)
    try{
      await api('/users/profile','POST',{...fields,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',
        offsetMinutes:-new Date().getTimezoneOffset()})
      location.reload()
    }catch(err){show(err instanceof Error?err.message:'Could not save profile');busy(false)}
  }
  return <form className="grid gap-3" onSubmit={submit}>
    <h2 className="font-medium">Create your study profile</h2>
    <label>Display name<input className={field+' block w-full'} required maxLength={80} name="name" autoComplete="nickname" placeholder="A nickname is fine"/></label>
    <label>Course or class (optional)<input className={field+' block w-full'} name="program" maxLength={100}/></label>
    <label>AI language<select className={field+' block w-full'} name="defaultLang"><option value="en">English</option><option value="hi">Hindi</option></select></label>
    <button className={primary} disabled={pending}>Save and open dashboard</button>
    <button type="button" className={secondary} disabled={pending} onClick={async()=>{
      try{await api('/auth/logout','POST',{}); location.reload()}catch{show('Sign out failed. Please retry.')}
    }}>Sign out</button>
    {error&&<p role="alert">{error}</p>}
  </form>
}

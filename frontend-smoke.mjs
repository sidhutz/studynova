// Render the existing views against a fresh in-memory backend without a browser or real accounts.
import { createServer } from 'vite'
import { execFileSync } from 'node:child_process'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import assert from 'node:assert/strict'

const data=JSON.parse(execFileSync('python',['-B','-c',`from app.services.workspace import load
from app.database.store import local
import json
with local(':memory:') as db:
 print(json.dumps(load(db)))`],{cwd:'backend',encoding:'utf8'}))
const views=['Overview','Tutor','Documents','Notes','Quizzes','Flashcards','Planner','MindMaps','Progress','Settings','Help','Profile'].map(name=>name+'View')
globalThis.testWorkspace={...data,activeConversationId:'',activeDocumentId:'',activeNoteId:''}
globalThis.window={addEventListener(){},removeEventListener(){},setTimeout:()=>0,dispatchEvent(){}}
const server=await createServer({
  mode:'localdb',server:{middlewareMode:true,hmr:false,watch:null},
  optimizeDeps:{noDiscovery:true,include:[]},
  plugins:[{name:'test-view-exports',enforce:'pre',transform(src,id){
    if(id.endsWith('/studynova_ai.tsx'))return 'function initAccount(value){account=value}\n'+src.replace('  toasts: [],','  ...globalThis.testWorkspace, toasts: [],')+'\nexport { useStore, applyStats, flush, initAccount, savePdfMaterial, accuracy, nextInterval, '+views.join(',')+' }'
  }}]
})
try{
  const {SignIn,ProfileSetup,authorizationUrl,googleNotice}=await server.ssrLoadModule('/AccountAccess.tsx')
  const profileForm=renderToString(createElement(ProfileSetup))
  assert.match(profileForm,/Create your study profile/)
  assert.match(profileForm,/Save and open dashboard/)
  const {notePrompt}=await server.ssrLoadModule('/noteAssist.ts')
  {
  const note={title:'Gravity',content:'Private draft'}
  const topic=notePrompt('generate',note,'hi')
  assert.match(topic.text,/Gravity/)
  assert.match(topic.text,/Hindi/)
  assert.ok(!topic.text.includes(note.content))
  assert.throws(()=>notePrompt('generate',{...note,title:'Untitled Note'},'en'))
  assert.throws(()=>notePrompt('summarize',{...note,content:''},'en'))
  for(const action of ['summarize','expand','checklist'])assert.ok(notePrompt(action,note,'en').text.includes(note.content))
  }
  console.log('Profile form and four Smart Notes prompts passed')
  for(const google of [true,false]){
    const html=renderToString(createElement(SignIn,{google,notice:''}))
    assert.ok(html.includes('Continue with Google')&&html.includes('Sign up'))
    assert.equal(html.includes('Google sign-in is not configured'),!google)
    assert.equal(/<button[^>]* disabled=""[^>]*><span[^>]*>G<\/span>Continue with Google/.test(html),!google)
  }
  globalThis.location={origin:'https://test.invalid'}
  const target='https://accounts.google.com/o/oauth2/v2/auth?redirect_uri=https://test.invalid/api/v1/auth/google/callback'
  assert.equal(authorizationUrl(target),target)
  for(const bad of [target.replace('accounts.google.com','example.org'),target.replace('test.invalid','other.invalid'),target+'&redirect_uri=other'])
    assert.throws(()=>authorizationUrl(bad))
  assert.equal(googleNotice('#google=failed&code=untrusted'),'')
  console.log('Sign-in rendering and redirect guards passed')
  const app=await server.ssrLoadModule('/studynova_ai.tsx')
  assert.equal(app.accuracy([{score:1,total:1},{score:1,total:3}]),50)
  assert.equal(app.nextInterval({reps:1},3),6)
  assert.equal(app.nextInterval({reps:4,intervalDays:15,ease:2.5},4),38)
  assert.equal(app.nextInterval({reps:4},1),1)
  app.applyStats(data.analytics)
  app.useStore.setState({...data,activeNoteId:'',activeConversationId:'',activeDocumentId:''})
  for(const name of views){
    const html=renderToString(createElement(app[name]))
    assert.ok(html.length>50,name)
    assert.ok(!html.includes('Aarav')&&!html.includes('aarav.mehta@'),name)
    if(name==='ProfileView')assert.ok(html.includes('value="Student"'))
    console.log('Rendered',name)
  }
  app.initAccount(data.account)
  let saved
  globalThis.fetch=async (url,options)=>{
    assert.equal(url,'/api/v1/workspace')
    const text=execFileSync('python',['-B','-c',`import json,sys
from app.services.workspace import save,load
from app.database.store import local
with local(':memory:') as db:
 payload=json.load(sys.stdin)
 db.sql('UPDATE users SET revision=:r WHERE id=:owner',r=payload['revision'])
 result=save(db,payload)
 print(json.dumps([result,load(db)]))`],{cwd:'backend',input:options.body,encoding:'utf8'})
    const [result,state]=JSON.parse(text)
    saved=state
    return new Response(JSON.stringify(result))
  }
  const state=app.useStore.getState()
  const note=state.createNote({title:'New note'})
  state.updateNote(note,{content:'New text'})
  state.createConversation()
  state.addTask({day:'Wed',type:'practice',priority:'low',subjectId:'os',timeSlot:'12:15',title:'Read',durationMin:30,completed:false})
  state.addFlashcard({deckId:'deck_os',front:'question',back:'answer'})
  state.reviewFlashcard(app.useStore.getState().flashcards[0].id,3)
  state.addMindMapChild('mm_root','Leaf')
  await app.flush()
  assert.equal(saved.notes[0].content,'New text')
  assert.equal(saved.tasks[0].title,'Read')
  assert.equal(saved.conversations.length,1)
  assert.equal(saved.flashcards[0].reps,1)
  assert.equal(saved.mindMapNodes[1].label,'Leaf')
  const fixtures=JSON.parse(execFileSync('python',['-B','-c',`import json,pymupdf
from app.services import pdf_study
from app.database.store import local
with local(':memory:') as s,pymupdf.open() as pdf:
 pdf.new_page().insert_text((25,55),'Chlorophyll absorbs sunlight in green leaves.')
 pdf.new_page().insert_text((25,55),'Roots capture water and minerals from soil.')
 doc=pdf_study.upload(s,pdf.tobytes(),'plants.pdf')
 print(json.dumps(dict(doc=doc,outputs={k:pdf_study.material(s,doc['id'],k) for k in ('notes','cards','map','plan')})))`],{cwd:'backend',encoding:'utf8'}))
  const {doc,outputs}=fixtures
  app.useStore.setState({documents:[doc],activeDocumentId:doc.id})
  Object.assign(app.useStore.getInitialState(),{documents:[doc],activeDocumentId:doc.id})
  const pdfHtml=renderToString(createElement(app.DocumentsView))
  for(const label of ['Quick revision','Page reader','Keyword map','Everyday example','View page 1'])assert.ok(pdfHtml.includes(label),label)
  const {VisualPage}=await server.ssrLoadModule('/VisualPage.tsx')
  for(const rows of [['Event When it occurs Example','onclick User clicks an element Button click'],['Event','When it occurs','Example','onclick','User clicks an element','Button click']]){
    const page=renderToString(createElement(VisualPage,{lines:['16. Features of DHTML','• Animation: elements can move.','17. DHTML Events','An event','happens.',...rows,'<script>example</script>']}))
    for(const label of ['Features of DHTML','Collapse all','Animation','elements can move.','An event happens.','<td class="p-2">Button click</td>','Try onclick','&lt;script&gt;'])assert.ok(page.includes(label),label)
  }
  assert.ok(!pdfHtml.includes('Next page'))
  for(const label of ['Revision map','Flow','Cards','Test yourself','Got it','Chlorophyll','absorbs','sunlight in green leaves.'])assert.ok(pdfHtml.includes(label),label)
  for(const text of ['Quick practice','Create practice quiz','Generate flashcards','Generate smart note','Plan reviews','Create mind map'])assert.ok(pdfHtml.includes(text),text)
  assert.ok(renderToString(createElement(app.QuizzesView)).includes('Only selected PDF passages'))
  for(const kind of ['notes','cards','map','plan'])app.savePdfMaterial(doc,kind,outputs[kind])
  const after=app.useStore.getState()
  assert.equal(after.decks[0].title,'plants.pdf')
  assert.equal(after.flashcards.filter(c=>c.deckId==='pdf_'+doc.id).length,2)
  assert.ok(after.notes[0].content.includes('## Page 2'))
  assert.ok(after.tasks.some(t=>t.title.includes('plants.pdf')))
  assert.ok(after.mindMapNodes.some(n=>n.note.includes('p. 2')))
  for(const kind of ['notes','cards','map','plan'])app.savePdfMaterial(doc,kind,outputs[kind])
  for(const field of ['notes','flashcards','decks','mindMapNodes','tasks'])assert.equal(app.useStore.getState()[field].length,after[field].length)
  await app.flush()
  assert.equal(saved.decks[0].title,'plants.pdf')
  assert.equal(saved.tasks.filter(t=>t.title.includes('plants.pdf')).length,2)
  assert.equal(saved.flashcards.filter(c=>c.deckId==='pdf_'+doc.id).length,2)
  assert.ok(saved.notes[0].content.includes('## Page 2'))
  assert.ok(saved.mindMapNodes.some(n=>n.note.includes('p. 2')))
  console.log('PDF actions, source selection and duplicate checks passed')
  console.log('Zustand to SQLite round trip passed')
}finally{await server.close()}

// Empty demo collections must remain empty after a save and a fresh module load.
const collections=['notes','tasks','flashcards','conversations','documents','quizHistory']
let snapshot=JSON.stringify(Object.fromEntries(collections.map(key=>[key,[]])))
globalThis.window.localStorage={
  getItem(key){assert.equal(key,'studynova_ai_state_v1');return snapshot},
  setItem(key,value){assert.equal(key,'studynova_ai_state_v1');snapshot=value}
}
const demo=await createServer({
  mode:'demo',server:{middlewareMode:true,hmr:false,watch:null},
  optimizeDeps:{noDiscovery:true,include:[]},
  plugins:[{name:'demo-check',enforce:'pre',transform(src,id){
    if(id.endsWith('/studynova_ai.tsx'))return src+'\nexport {useStore}'
  }}]
})
try{
  const app=await demo.ssrLoadModule('/studynova_ai.tsx')
  const state=app.useStore.getState()
  for(const key of collections)assert.deepEqual(state[key],[])
  state.toggleTheme()
  for(const key of collections)assert.deepEqual(JSON.parse(snapshot)[key],[])
  console.log('Empty demo collections preserved')
}finally{await demo.close()}

const authenticated=await createServer({
  mode:'server',server:{middlewareMode:true,hmr:false,watch:null},
  optimizeDeps:{noDiscovery:true,include:[]}
})
try{
  const client=await authenticated.ssrLoadModule('/api.ts')
  assert.equal(client.mode,'server')
  client.bindAccount('test-owner')
  let signedOut=0
  window.dispatchEvent=e=>{if(e.type==='signed-out')signedOut++}
  let statuses=[],calls=[]
  globalThis.fetch=async(url,options)=>{
    assert.equal(options.headers['X-Study-Account'],'test-owner')
    assert.equal(options.credentials,'same-origin')
    assert.equal(options.redirect,'error')
    calls.push(url)
    assert.ok(statuses.length)
    return new Response('{}',{status:statuses.shift()})
  }
  for(const path of ['/auth/google/link','/auth/google/unlink','/auth/change-password']){
    calls=[]
    statuses=[401,200,200]
    await client.api(path,'POST',{})
    assert.deepEqual(calls,['/api/v1'+path,'/api/v1/auth/refresh','/api/v1'+path])
  }
  statuses=[401]
  await assert.rejects(client.api('/auth/login','POST',{}),e=>e.status===401)
  statuses=[401,503]
  await assert.rejects(client.api('/workspace'),e=>e.status===503)
  assert.equal(signedOut,0)
  statuses=[401,401]
  await assert.rejects(client.api('/workspace'),e=>e.status===401)
  assert.equal(signedOut,1)
  console.log('Protected action refresh, outage and expiration passed')
}finally{await authenticated.close()}

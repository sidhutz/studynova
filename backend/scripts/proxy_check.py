"""Run from the project root. Requires unused ports 5174/8000. Uses RAM only."""
import subprocess
import sys
from pathlib import Path
from threading import Thread
sys.path.insert(0,str(Path('backend').resolve()))
import local

local.DB=':memory:'
with local.HTTPServer(('127.0.0.1',8000),local.Handler) as http:
    thread=Thread(target=http.serve_forever,daemon=True)
    thread.start()
    try:
        subprocess.run(['node','--input-type=module','-e',"""
import {createServer} from 'vite'
import assert from 'node:assert/strict'
const vite=await createServer({mode:'localdb',server:{host:'127.0.0.1',port:5174,strictPort:true},
 optimizeDeps:{noDiscovery:true,include:[]}})
try{
 await vite.listen()
 const origin='http://127.0.0.1:5174'
 const headers={'X-StudyNova':'1','Content-Type':'application/json',Origin:origin}
 const url=origin+'/api/v1/workspace'
 const r=await fetch(url,{headers})
 assert.equal(r.status,200)
 const state=await r.json()
 assert.equal(state.account,'local')
 const saved=await fetch(url,{headers,method:'PUT',body:JSON.stringify(state)})
 assert.equal(saved.status,200)
 assert.equal((await saved.json()).revision,1)
 const bank=await fetch(origin+'/backend/app/services/questions.json')
 assert.ok([403,404].includes(bank.status))
 console.log('Proxy GET, PUT and private file restriction passed')
}finally{await vite.close()}
"""],check=True,timeout=30)
    finally:
        http.shutdown()
        thread.join()

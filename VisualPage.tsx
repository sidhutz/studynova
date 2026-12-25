import React, {useMemo, useState} from 'react'
import {ChevronDown, MousePointerClick, Layers, Palette, Zap, RefreshCw, MessageSquare, BookOpen} from 'lucide-react'

type Block = {kind:'heading'|'text'|'features'|'events'; lines:string[]}
const heading=/^(\d{1,3}(?:\.\d+)*[.)])\s+(.{1,85})$/
const bullet=/^[•·●▪◦‣◆–-]\s*/
const eventHeader=/^event\s+when it occurs\s+example$/i
const eventRow=/^on[a-z]+\b/i

export function blocksFor(lines:string[]){
  const result:Block[]=[]
  const add=(kind:Block['kind'],line:string)=>result.push({kind,lines:[line]})
  const clean=lines.map(l=>l.trim()).filter(Boolean)
  for(let i=0;i<clean.length;i++){
    const line=clean[i],prev=result[result.length-1]
    if(eventHeader.test(line)){
      add('events',line)
    }else if(/^event$/i.test(line)&&/^when it occurs$/i.test(clean[i+1])&&/^example$/i.test(clean[i+2])){
      add('events',clean.slice(i,i+3).join(' ')); i+=2
    }else if(heading.test(line)&&!/[.!?।]$/.test(line)){
      add('heading',line)
    }else if(bullet.test(line)&&!/^[-–]\d/.test(line)){
      if(prev?.kind==='features')prev.lines.push(line)
      else add('features',line)
    }else if(eventRow.test(line)&&prev?.kind==='events'){
      prev.lines.push(line)
    }else if(prev?.kind==='events'&&prev.lines.length>1&&prev.lines[prev.lines.length-1].split(/\s{2,}/).length<3&&/^on\w+$/.test(prev.lines[prev.lines.length-1].split(/\s{2,}/)[0]||'')){
      prev.lines[prev.lines.length-1]+='  '+line
    }else if(prev&&(prev.kind==='features'||prev.kind==='text')&&/^[a-z]/.test(line)&&!/[.!?।;]$/.test(prev.lines[prev.lines.length-1])){
      prev.lines[prev.lines.length-1]+=' '+line
    }else add('text',line)
  }
  return result
}

function EventTable({lines}:{lines:string[]}){
  const [clicks,setClicks]=useState(0)
  const labels=lines[0].match(/^(event)\s+(when it occurs)\s+(example)$/i)!
  return <div className="rounded-xl border border-[var(--border)] overflow-hidden">
    <table className="w-full text-left table-fixed text-[0.91em]">
      <thead className="bg-indigo-500/10"><tr>{labels.slice(1).map(l=><th key={l} className="p-2 font-semibold">{l}</th>)}</tr></thead>
      <tbody>{lines.slice(1).map((row,i)=>{
        const [,event,rest]=row.match(/^(\S+)\s*(.*)$/)!
        const cells=rest.split(/\s{2,}|\s*\|\s*|\s+(?=[A-Z][a-z]+(?:\s|$))/)
        return <tr key={i} className="border-t border-[var(--border)]">
          <td className="p-2 font-mono font-semibold text-[var(--accent)]">{event}</td>
          {cells.length===2&&cells.every(Boolean)?cells.map((v,j)=><td key={j} className="p-2">{v}</td>):<td colSpan={2} className="p-2 whitespace-pre-wrap">{rest}</td>}
        </tr>
      })}</tbody>
    </table>
    {lines.some(l=>/^onclick\b/i.test(l))&&<div className="flex flex-wrap items-center gap-3 p-3 border-t border-[var(--border)] bg-[var(--bg-main)]">
      <button onClick={()=>setClicks(n=>n+1)} className="rounded-lg bg-indigo-600 text-white px-3 py-2 text-xs flex items-center gap-2"><MousePointerClick size={15}/>Try onclick</button>
      <span aria-live="polite" className="text-xs">{clicks?'Clicks recorded · '+clicks:'Click to trigger the event'}</span>
    </div>}
  </div>
}

const colors=['#6366f1','#0d9488','#d97706','#9333ea','#db2777','#0284c7']
const icons=[Layers,Palette,Zap,MousePointerClick,MessageSquare,RefreshCw]
function Features({lines}:{lines:string[]}){
  const [closed,setClosed]=useState<number[]>([])
  return <div className="space-y-2">
    <div className="flex justify-between items-center gap-2 text-xs text-[var(--text-secondary)]">
      <span>{lines.length} {lines.length===1?'point':'points'}</span>
      <button className="font-semibold text-[var(--accent)] py-1" onClick={()=>setClosed(closed.length?[]:lines.map((_,i)=>i))}>{closed.length?'Expand all':'Collapse all'}</button>
    </div>
    <div className="grid gap-3" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,195px),1fr))'}}>
      {lines.map((raw,i)=>{
        const line=raw.replace(bullet,'').trim()||raw
        const split=line.match(/^(.{1,55}?)[:：]\s+(.+)$/)
        const color=colors[i%colors.length], Icon=icons[i%icons.length],open=!closed.includes(i)
        return <button key={i} aria-expanded={open} onClick={()=>setClosed(open?[...closed,i]:closed.filter(n=>n!==i))}
          className="text-left rounded-xl border p-3.5 flex flex-col gap-2.5 transition-shadow hover:shadow-md focus-visible:outline-offset-2 min-w-0"
          style={{background:'color-mix(in srgb,'+color+' 6%, var(--bg-surface))',borderColor:'color-mix(in srgb,'+color+' 30%, var(--border))'}}>
          <span className="flex w-full gap-2 items-center">
            <span className="rounded-lg p-2" style={{background:color+'1f',color}}><Icon size={17}/></span>
            <span className="font-semibold leading-snug min-w-0 flex-1">{split?.[1]||'Point '+(i+1)}</span>
            <ChevronDown size={15} className={open?'rotate-180 shrink-0':'shrink-0'}/>
          </span>
          {open&&<span className="leading-relaxed">{split?.[2]||line}</span>}
        </button>
      })}
    </div>
  </div>
}

export function VisualPage({lines}:{lines:string[]}){
  const blocks=useMemo(()=>blocksFor(lines),[lines])
  return <div className="space-y-4" style={{overflowWrap:'anywhere'}}>
    {blocks.map(({kind,lines},i)=>{
      if(kind==='heading'){
        const [,num,title]=lines[0].match(heading)!
        return <h2 key={i} className="flex items-center gap-3 font-semibold text-[1.21em] tracking-tight leading-snug pt-2">
          <span className="rounded-xl px-3 py-2 bg-gradient-to-br from-indigo-600 to-violet-600 text-white text-[0.84em] tabular-nums">{num.slice(0,-1)}</span>{title}
        </h2>
      }
      if(kind==='features')return <Features key={i} lines={lines}/>
      if(kind==='events')return <EventTable key={i} lines={lines}/>
      if(i===0||blocks[i-1].kind==='heading')return <div key={i} className="flex gap-3 bg-indigo-500/5 rounded-r-xl border-l-[3px] border-indigo-500 p-4">
        <BookOpen size={18} className="shrink-0 text-[var(--accent)] mt-1"/><p>{lines[0]}</p>
      </div>
      return <p key={i}>{lines[0]}</p>
    })}
  </div>
}

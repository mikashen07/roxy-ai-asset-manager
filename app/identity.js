// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const fs=require('node:fs'),f=fs.promises,p=require('node:path'),crypto=require('node:crypto')
const key=x=>process.platform==='win32'?p.resolve(x).toLowerCase():p.resolve(x)
async function sample(file,size){
 const h=crypto.createHash('sha256').update(String(size)),fd=await f.open(file,'r')
 try{for(const at of new Set([0,Math.max(0,Math.floor(size/2)-32768),Math.max(0,size-65536)])){let b=Buffer.alloc(Math.min(65536,Math.max(0,size-at)));let r=await fd.read(b,0,b.length,at);h.update(b.subarray(0,r.bytesRead))}return h.digest('hex')}
 finally{await fd.close()}
}
async function digest(file,signal){const h=crypto.createHash('sha256');for await(const b of fs.createReadStream(file,{highWaterMark:4*1024*1024,signal}))h.update(b);return h.digest('hex').toUpperCase()}
function folder(name,id){return name.replace(/[^\p{L}\p{N}._ -]/gu,'_').slice(0,44).trim()+'__'+id.slice(0,12)}
class Identity{
 constructor(lib){this.lib=lib}
 begin(){this.previous=this.lib.get('model_identity_v1',{});this.records={...this.previous};this.used=new Set()}
 async assign(file,stat,name,legacy){
  const s=await f.stat(file,{bigint:true}),fid=s.ino===0n?'':String(s.dev)+':'+String(s.ino)+':'+String(s.birthtimeNs)
  if(Number(s.size)!==stat.size||Number(s.mtimeMs)!==Math.trunc(stat.mtimeMs))throw Error('File changed during scan')
  const path=key(file),sig=stat.size+'/'+stat.mtimeMs,prior=Object.values(this.previous)
  const own=prior.find(r=>r.path===path&&r.sig===sig&&r.fid===fid&&!this.used.has(r.id))
  const fp=own?.fp||await sample(file,stat.size)
  let match=own
  // Same-volume move: require file identity, size, timestamps and sampled content.
  if(!match&&fid)match=prior.find(r=>r.fid===fid&&r.sig===sig&&r.fp===fp&&!this.used.has(r.id)&&(!fs.existsSync(r.path)||r.path===path))
  // Cross-volume or modified timestamp: use an actual previously verified SHA256, not a filename.
  let sha=match?.sha||null
  if(!match){
   let candidates=prior.filter(r=>r.fp===fp&&r.size===stat.size&&!this.used.has(r.id)&&(r.path===path||!fs.existsSync(r.path))).map(r=>{const c=this.lib.get('civi:'+r.id,null),h=this.lib.get('filehash:'+r.id,null);return {...r,sha:r.sha||(h?.sig===r.sig?h.sha:null)||(c?.sig===r.sig?c.sha:null)}}).filter(r=>/^[0-9a-f]{64}$/i.test(r.sha||''))
   if(candidates.length){sha=await digest(file);let exact=candidates.filter(r=>r.sha.toUpperCase()===sha);if(exact.length===1)match=exact[0]}
  }
  // First migration preserves the original stable storage keys, never moves data folders.
  const hadLegacy=prior.some(r=>r.id===legacy)
  let id=match?.id||(!hadLegacy&&!this.used.has(legacy)?legacy:crypto.randomUUID().replaceAll('-','').slice(0,24))
  // A replacement with a legacy path already belonging to a different record must use a new ID.
  if(!match&&prior.some(r=>r.path===path||r.id===id))id=crypto.randomUUID().replaceAll('-','').slice(0,24)
  const remote=this.lib.get('civi:'+id,null)
  if(!sha&&remote?.sig===sig&&/^[0-9a-f]{64}$/i.test(remote.sha||''))sha=remote.sha.toUpperCase()
  if(match&&remote?.sig===match.sig&&match.sig!==sig&&sha&&remote.sha?.toUpperCase()===sha)this.lib.set('civi:'+id,{...remote,sig})
  const check=await f.stat(file)
  if(check.size!==stat.size||check.mtimeMs!==stat.mtimeMs)throw Error('File changed during scan')
  this.records[id]={id,path,fid,fp,size:stat.size,sig,sha,folder:match?.folder||folder(name,id)};this.used.add(id)
  return this.records[id]
 }
 finish(){this.lib.set('model_identity_v1',this.records)}
}
module.exports={Identity,digest,sample}

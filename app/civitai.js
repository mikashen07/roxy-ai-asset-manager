// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const servers={official:'civitai.com',red:'civitai.red',work:'civitai.work'}
function safeUrl(url,json,mode){
 const u=new URL(url)
 if(u.username||u.password||u.protocol!=='https:'||u.port||u.hash||u.search)throw Error('无法使用此地址')
 const host=u.hostname
 const ok=json?
 ((mode==='auto'?['red','work','official']:[mode]).some(k=>servers[k]===host)&&
 (/^\/api\/v1\/(?:models\/\d+|model-versions\/by-hash\/[0-9a-f]{64})$/i).test(u.pathname)):
 (['image.civitai.com','blobs-b2.civitai.com'].includes(host))
 if(!ok)throw Error('来源未授权')
}
function decodeSource(data,source,sha){
 if(!/^[A-F0-9]{64}$/.test(sha))throw Error('需要完整文件哈希')
 if(!num(data?.id)||!num(data?.modelId)||!arr(data?.files).some(x=>tidy(x.hashes?.SHA256).toUpperCase()===sha))throw Error('版本哈希不符')
 return {v:data,m:null}
}
async function lookup(sync,sha,progress){
 if(!/^[0-9A-F]{64}$/.test(sha))throw Error('哈希格式无效')
 const plan=sync.mode==='auto'?['red','work','official']:[sync.mode]
 let error
 for(const source of plan){
 const server=servers[source],base='https://'+server+'/api/'
 progress('核对版本 · '+server)
 try{
 const raw=await sync.fetch(base+'v1/model-versions/by-hash/'+sha,true)
 let {v,m}=decodeSource(raw,source,sha)
 verify(v,sha)
 const notes=[]
 if(source==='official'){
 try{m=await sync.fetch(BASE+'models/'+v.modelId,true)}
 catch(e){if(sync.controller.signal.aborted)throw e;notes.push('模型详情未取得')}
 }
 const parsed=parse(v,m,sha,sync.expanded)
 parsed.source=server;parsed.mode=sync.mode
 for(const key of ['title','author','base','trigger','desc','tags'])parsed.fields[key]=plain(parsed.fields[key])
 parsed.version=plain(parsed.version)
 return {parsed,notes}
 }catch(e){
 if(sync.controller.signal.aborted||[401,403,429].includes(e.status))throw e
 error=e
 }
 }
 if(error?.status===404){error.missing=true;error.message='所选来源未收录'}
 throw error||Error('资料不可用')
}


'use strict'
const fs=require('node:fs'),f=fs.promises,p=require('node:path'),crypto=require('node:crypto')
const {setTimeout:sleep}=require('node:timers/promises')
const BASE='https://civitai.com/api/v1/'
const tidy=x=>typeof x==='string'?x.trim().slice(0,65536):''
const arr=x=>Array.isArray(x)?x:[]
const signature=a=>a.size+'/'+a.time
const num=x=>Number.isSafeInteger(x)&&x>0
function plain(s){
 const code={nbsp:' ',amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",ndash:'–',mdash:'—'}
 return tidy(s).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<\/?(?:br|p|div|li|h\d|tr)\b[^>]*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&(#[xX][0-9a-fA-F]+|#\d+|\w+);/g,(full,x)=>{
  if(x[0]!=='#')return Object.hasOwn(code,x)?code[x]:full
  let n=Number(x.slice(1).replace(/^x/i,'0x'));return n>0&&n<=0x10ffff?String.fromCodePoint(n):''
 }).replace(/\n\s*\n+/g,'\n').trim()
}
function weight(v,entry,vs,ms){
 for(let val of [v?.settings?.strength,entry?.settings?.strength,v?.recommendedStrength,entry?.recommendedStrength]){
  if((typeof val==='number'||typeof val==='string'&&/^-?\d+(?:\.\d+)?$/.test(val))&&Number.isFinite(+val)&&Math.abs(+val)<=20)return {value:String(+val),source:'版本参数',quote:'strength = '+val}
 }
 const re=/(?:\b(?:recommended|suggested|optimal|best)\s+(?:lora\s+)?(?:strength|weight|multiplier)s?|\b(?:weight|strength)\s*[:=]|(?:推荐|建议|最佳)\s*(?:使用)?\s*(?:lora\s*)?(?:权重|强度)|(?:权重|强度)\s*[:：]|\brecommend\s+starting\s+(?:at|with))\s*(?:is|of|from|between|为|范围|在)?\s*[:：=]?\s*\[?\s*(-?(?:\d{1,2}(?:\.\d+)?|\.\d+))(?:\s*(?:-|~|–|—|至|到|～|to|and|,)\s*(-?(?:\d{1,2}(?:\.\d+)?|\.\d+)))?(?![\d%]|\.\d)/i
 for(const [s,where] of [[vs,'版本说明'],[ms,'模型说明']])for(let line of s.split('\n')){
  const m=line.match(re)
  if(!m||Math.abs(+m[1])>20||m[2]&&Math.abs(+m[2])>20)continue
  if(/(?:negative|clip|controlnet|other|不|不要|不推荐|不建议|not|not recommended|do not|avoid|never)\s*$/i.test(line.slice(0,m.index))||/^(?:\s*%|\s*(?:steps|epochs|pixels|minutes|GB)\b)/i.test(line.slice(m.index+m[0].length)))continue
  return {value:String(+m[1])+(m[2]?' ～ '+Number(m[2]):''),source:where+'提取 · 请核对',quote:line.length<240?line:line.slice(Math.max(0,m.index-60),m.index+140)}
 }
 return null
}
function unrestricted(x){
 return !x||(typeof x==='object'&&!['private','isPrivate','restricted','isRestricted','locked','isLocked','hidden','isHidden','requiresLogin','requiresAuth','requiresPurchase','requiresMembership','blocked','unpublished','deletedAt','needsReview','isMinor','hasMinor','explicit','isExplicit','adultOnly','isAdult','isNsfw','isExplicitContent','isRestrictedContent','minor','isHiddenForUsers','isBlocked','isDeleted','requiresSubscription','isPaid','requiresPurchaseToView','isUnpublished','isLockedForUser'].some(k=>x[k])&&
 ['public','isPublic','isAvailable','published','isPublished','canView','canDownload'].every(k=>!(k in x)||x[k]===true)&&
 ['availability','visibility','access','status'].every(k=>!(k in x)||['public','published'].includes(String(x[k]).toLowerCase())))
}
function grade215(x){
 if(!x||typeof x!=='object'||!unrestricted(x)||x.type&&x.type!=='image'||'minor' in x&&x.minor!==false||'nsfw' in x&&![false,'None'].includes(x.nsfw))return 0
 const levels=['nsfwLevel','browsingLevel','rating'].filter(k=>k in x).map(k=>[1,'1','PG','None'].includes(x[k])?1:[2,'2','PG13','PG-13'].includes(x[k])?2:0)
 if(!levels.length||levels.some(n=>n!==levels[0]))return 0
 if(levels[0]===2&&(x.minor!==false||x.type!=='image'||!(x.nsfw===false||x.nsfw==='None')))return 0
 return levels[0]
}
function allowedImage(x,expanded=false){
 try{
 const level=grade215(x)
 if(!level||level===2&&expanded!==true)return false
 const u=new URL(x.url)
 return u.origin==='https://image.civitai.com'&&!u.username&&!u.password&&!u.search&&!u.hash&&/\.(png|jpeg|jpg|webp)$/i.test(u.pathname)&&(!x.width||!x.height||x.width*x.height<=36000000)
 }catch{return false}
}
const none215='资料已匹配 · 未返回符合所选范围的公开效果图，可手动添加'
function verify(v,sha){
 if(!num(v?.id)||!num(v?.modelId)||!arr(v.files).some(y=>tidy(y?.hashes?.SHA256).toUpperCase()===sha))throw Error('版本校验失败，未写入')
 const t=tidy(v.model?.type).toUpperCase()
 if(t&&!['LORA','LOCON','DORA','LYCORIS'].includes(t))throw Error('匹配到的资源类型不是 LoRA')
}
function parse(v,m,sha,expanded=false){
 verify(v,sha)
 if(m&&m.id!==v.modelId)throw Error('模型编号不一致')
 const entry=arr(m?.modelVersions).find(x=>x.id===v.id)
 const vs=plain(v.description||entry?.description),ms=plain(m?.description)
 const tags=[...new Set([...arr(m?.tags),...arr(v.model?.tags),...arr(v.tags)].map(x=>tidy(x?.name||x)).filter(Boolean))].slice(0,150)
 const fields={
 title:tidy(m?.name||v.model?.name),author:tidy(m?.creator?.username||v.creator?.username||v.model?.creator?.username),
 base:tidy(v.baseModel||entry?.baseModel),trigger:[...new Set([...arr(v.trainedWords),...arr(entry?.trainedWords)].map(tidy).filter(Boolean))].join(', '),
 desc:[vs,ms!==vs?ms:''].filter(Boolean).join('\n\n').slice(0,65536),tags:tags.join(', '),
 url:'https://civitai.com/models/'+v.modelId+'?modelVersionId='+v.id}
 const grades=new Map()
 if([v,m,v.model,entry].every(unrestricted))for(const x of [...arr(v.images),...arr(entry?.images)]){
 if(!x||typeof x.url!=='string')continue
 const permit=expanded&&[x,v,m,v.model,entry].some(y=>y&&(y.public===true||y.isPublic===true||[y.availability,y.visibility,y.access].some(z=>typeof z==='string'&&z.toLowerCase()==='public')))
 const g=allowedImage(x,permit)?grade215(x):0
 grades.set(x.url,grades.has(x.url)&&grades.get(x.url)!==g?0:g)
 }
 const imgs=[...grades.keys()].filter(u=>grades.get(u)).sort((a,b)=>grades.get(a)-grades.get(b)).slice(0,30)
 const urlGrades=Object.fromEntries(imgs.map(u=>[u,grades.get(u)]))
 return {sha,modelId:v.modelId,versionId:v.id,version:tidy(v.name),fields,weight:weight(v,entry,vs,ms),imgs,urlGrades}
}
function formatImage(b){
 if(b.length<100)throw Error('图片内容不完整')
 if(b.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&b.readUInt32BE(16)*b.readUInt32BE(20)<=36000000)return 'png'
 if(b.subarray(0,3).toString('hex')==='ffd8ff')return 'jpg'
 if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'webp'
 throw Error('格式不支持')
}
async function hashFile(a,signal,progress){
 let h=crypto.createHash('sha256'),n=0,at=0
 for await(let b of fs.createReadStream(a.file,{highWaterMark:1024*1024,signal})){
  signal.throwIfAborted();h.update(b);n+=b.length
  if(Date.now()-at>350){at=Date.now();progress(Math.floor(n*100/a.size))}
 }
 await sameFile(a)
 return h.digest('hex').toUpperCase()
}
async function sameFile(a){
 const s=await f.stat(a.file)
 if(s.mtimeMs!==a.time||s.size!==a.size)throw Error('原件已变化，请刷新索引')
}
async function atomic(file,value){
 let tmp=file+'.'+crypto.randomUUID()+'.tmp'
 try{await f.writeFile(tmp,value,{flag:'wx'});await f.rename(tmp,file)}
 finally{await f.unlink(tmp).catch(()=>{})}
}
function stateFor(lib,a){
 const item=lib.get('civi:'+a.id,null)
 if(!item||item.sig!==signature(a))return null
 return item
}
function mergeRemote(lib,a,user,pics){
 const info=stateFor(lib,a)
 a.cloud=info||null
 if(!info?.fields)return []
 const fields=info.fields
 for(let [k,v] of Object.entries(fields)){
  if(v&&!Object.hasOwn(user,k)&&!a.meta[k]&&['title','author','base','trigger','desc','tags','url'].includes(k))a.meta[k]=v
 }
 if(!Object.hasOwn(user,"tags")&&fields.tags)a.meta.tags=[...new Set((a.meta.tags||'').split(/[,，、;；\n]/).concat(fields.tags.split(',')).map(v=>v.trim()).filter(Boolean))].join(', ')
 const files=(info.files||[]).filter(n=>/^[a-f0-9]{16}\.(?:png|webp|jpg)$/.test(n)).map(n=>p.join(pics,'Civitai',n)).filter(x=>fs.existsSync(x))
 if(files.length<(info.files||[]).length){
  a.cloud.files=files.map(x=>p.basename(x))
  a.cloud.status='partial';a.cloud.message='效果图已移动或删除，可以重新匹配'
 }
 return files
}
class Sync{
 constructor(lib,request,notify=()=>{},pause=850,compress=null){
  this.expanded=lib.get?.('syncPrefs',{})?.pg13===true;this.lib=lib;this.request=request;this.mode=lib.get?.('syncPrefs',{})?.source||'auto';this.notify=notify;this.pause=pause;this.last=0;this.compress=compress
 }
 stop(){this.controller?.abort()}
 async fetch(url,json){
  const signal=this.controller.signal
  safeUrl(url,json,this.mode)
  for(let tries=0;tries<1;tries++){
   signal.throwIfAborted()
   let wait=this.last+this.pause-Date.now()
   if(wait>0)await sleep(wait,null,{signal})
   this.last=Date.now()
   const abort=new AbortController(),onAbort=()=>abort.abort()
   signal.addEventListener('abort',onAbort,{once:true})
   const tm=setTimeout(onAbort,json?5000:4500)
   try{
    const options={signal:abort.signal,credentials:'omit',redirect:'manual',cache:'no-store',headers:{Accept:json?'application/json':'image/jpeg, image/png, image/webp'}}
    let target=url,r
    for(let i=0;i<=4;i++){
     r=await this.request(target,options)
     if(![301,302,303,307,308].includes(r.status))break
     await r.body?.cancel().catch(()=>{})
     const loc=r.headers.get('location')
     if(!loc||json||i===4)throw Error('未允许的跳转')
     const to=new URL(loc,target)
     if(!['https://image.civitai.com','https://blobs-b2.civitai.com'].includes(to.origin)||to.username||to.password)throw Error('未允许的图片地址')
     safeUrl(to.href,json,this.mode);target=to.href
    }
    if(!r.ok){
     await r.body?.cancel().catch(()=>{})
     let e=Error('HTTP '+r.status)
     e.status=r.status
     throw e
    }
    const max=(json?12:16)*1024*1024
    if(Number(r.headers.get('content-length'))>max){abort.abort();throw Error('响应过大')}
    let blocks=[],n=0
    for await(let part of r.body){
     n+=part.byteLength
     if(n>max){abort.abort();throw Error('响应过大')}
     blocks.push(part)
    }
    let b=Buffer.concat(blocks)
    if(!json){
 const mime=(r.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()
 if(mime!==({jpg:'image/jpeg',webp:'image/webp',png:'image/png'})[formatImage(b)]||Number(r.headers.get('content-length'))&&Number(r.headers.get('content-length'))!==n)throw Error('图片类型或长度不匹配')
 const metadata=await require('sharp')(b,{limitInputPixels:36000000}).metadata()
 if(!metadata.width||!metadata.height||metadata.width*metadata.height>36000000||metadata.pages>1)throw Error('图片尺寸或格式不允许')
 return b
 }
    try{return JSON.parse(b.toString('utf8'))}catch{throw Error('站点未返回可读资料')}
   }catch(e){
    signal.throwIfAborted()
    if(e.status)throw e
    if(abort.signal.aborted)throw Error('请求超时')
    if(e.message==='响应过大'||e.message==='站点未返回可读资料')throw e
    throw Error('网络连接失败，请检查 Civitai 访问情况')
   }finally{clearTimeout(tm);signal.removeEventListener('abort',onAbort)}
  }
 }
 async process(a,count,progress,force){
  const lib=this.lib,signal=this.controller.signal,old=stateFor(lib,a)
  await sameFile(a)
  const cached=lib.get('filehash:'+a.id,null)
  let sha=!force&&(old?.sha||(cached?.sig===signature(a)?cached.sha:null))
  if(!sha)sha=await hashFile(a,signal,n=>progress('计算文件哈希 '+n+'%'))
  lib.set('filehash:'+a.id,{sig:signature(a),sha})
  if(count&&old?.pg13===this.expanded&&old.urlGrades&&old.imageUrls?.length&&old.imageUrls.every(u=>old.urlGrades[u]===1)&&!old?.source?.includes("archive")&&!force&&(old?.mode||'official')===this.mode&&old?.sha===sha&&old?.fields&&Array.isArray(old.imageUrls)&&old.status!=='error'&&old.fields.author&&!old.message?.includes('模型详情未取得'))return this.downloadSaved(a,old,count,progress)
  const {parsed,notes}=await lookup(this,sha,progress),{imgs,...info}=parsed
  // Keep the validated public image URLs for independent example retries.
  info.imageUrls=imgs;info.pg13=this.expanded
  let [pics,dir]=lib.dirs(a)
  const imageDir=p.join(pics,'Civitai')
  await f.mkdir(dir,{recursive:true})
  if(old?.sha===sha&&old.versionId&&(old.versionId!==info.versionId||old.modelId!==info.modelId))throw Error('版本编号冲突，保留已有资料')
  const prior=old?.sha===sha?old:null;info.fileGrades={...prior?.fileGrades}
  if(prior?.fields&&prior.modelId===info.modelId&&prior.versionId===info.versionId){
   for(let [k,v] of Object.entries(prior.fields))if(v)info.fields[k]=v
   info.weight=prior.weight??info.weight
  }
  let files=(prior?.files||[]).filter(n=>fs.existsSync(p.join(imageDir,p.basename(n))))
  if(count&&!imgs.length&&!files.length)notes.push(none215)
  if(count&&imgs.length)await f.mkdir(imageDir,{recursive:true})
  let hits=0,failures=0
  const save=async(status,message)=>{
   await sameFile(a)
   Object.assign(info,{files:[...files],downloaded:hits,status,message,sig:signature(a),date:Date.now()})
   await atomic(p.join(dir,'Civitai资料.json'),JSON.stringify(info,null,2))
   await atomic(p.join(dir,'Civitai作者介绍.txt'),info.fields.desc)
   lib.set('civi:'+a.id,info);await lib.attach(a)
  }
  // Preserve matched metadata before starting the optional downloads.
  if(count&&files.length<count)await save('partial','效果图尚未下载完成，可稍后补全')
  signal.throwIfAborted()
  for(let url of imgs){
   if(files.length>=count||failures>=2)break
   const key=crypto.createHash('sha256').update(url).digest('hex').slice(0,16)
   if(files.some(x=>x.startsWith(key+'.')))continue
   progress('下载效果图 '+(files.length+1)+' / '+count)
   try{
    let bytes=await this.fetch(url,false)
    formatImage(bytes)
    if(this.compress)bytes=this.compress(bytes)
    let name=key+'.'+formatImage(bytes)
    await atomic(p.join(imageDir,name),bytes)
    info.fileGrades[name]=info.urlGrades[url];files.push(name);hits++;await save('partial','效果图下载进度已保存')
   }catch(e){if(signal.aborted)throw e;failures++;if(!e.status||e.status===429)break}
  }
  if(failures&&files.length<count)notes.push('资料已匹配 · 效果图下载失败，可重试缺失项')
  if(!info.fields.author)notes.push('作者信息缺失')
  await sameFile(a);signal.throwIfAborted()
  Object.assign(info,{files,downloaded:hits,status:notes.length?'partial':'ok',message:notes.join('，'),sig:signature(a),date:Date.now()})
  await atomic(p.join(dir,'Civitai资料.json'),JSON.stringify(info,null,2))
  await atomic(p.join(dir,'Civitai作者介绍.txt'),info.fields.desc)
  lib.set('civi:'+a.id,info);await lib.attach(a)
  return info
 }
 async downloadSaved(a,old,count,progress){
  const lib=this.lib,signal=this.controller.signal,[pics,dir]=lib.dirs(a),imageDir=p.join(pics,'Civitai'),info={...old,fileGrades:{...old.fileGrades}},files=(old.files||[]).filter(n=>fs.existsSync(p.join(imageDir,p.basename(n))))
  let hits=0,failures=0
  await f.mkdir(dir,{recursive:true});await f.mkdir(imageDir,{recursive:true})
  const urls=(old.imageUrls||[]).filter(url=>old.urlGrades[url]===1&&allowedImage({url,nsfwLevel:old.urlGrades[url]}))
  const save=async(status,message)=>{await sameFile(a);Object.assign(info,{files:[...files],downloaded:hits,status,message,date:Date.now(),sig:signature(a)});await atomic(p.join(dir,'Civitai资料.json'),JSON.stringify(info,null,2));lib.set('civi:'+a.id,info);await lib.attach(a)}
  for(const url of urls){if(files.length>=count||failures>=2)break;signal.throwIfAborted();let key=crypto.createHash('sha256').update(url).digest('hex').slice(0,16);if(files.some(n=>n.startsWith(key+'.')))continue;progress('补充效果图 '+(files.length+1)+' / '+count)
   try{let bytes=await this.fetch(url,false);formatImage(bytes);if(this.compress)bytes=this.compress(bytes);let name=key+'.'+formatImage(bytes);await atomic(p.join(imageDir,name),bytes);info.fileGrades[name]=info.urlGrades[url];files.push(name);hits++;await save('partial','效果图下载进度已保存')}catch(e){if(signal.aborted)throw e;failures++;if(!e.status||e.status===429)break}}
  signal.throwIfAborted();let notes=[];if(!info.fields.author)notes.push('作者信息缺失');if(failures)notes.push('资料已匹配 · 效果图下载失败，可重试缺失项');if(!urls.length&&!files.length)notes.push(none215);if(old.message?.includes('模型详情未取得'))notes.push('模型详情未取得');await save(notes.length?'partial':'ok',notes.join('，'));return info
 }
 async run({mode='new',count=1,ids=[]}={}){
  if(this.controller||this.lib.busy)throw Error('索引或匹配正在进行')
  if(![0,1,3,5].includes(count)||!['new','retry','all','selected','missing'].includes(mode))throw Error('请选择匹配范围')
  const selected=new Set(ids)
  let tasks=[...this.lib.data.values()].filter(a=>{
   if(a.cat!=='loras'||a.type!=='model')return false
   let old=a.cloud||stateFor(this.lib,a)
   if(mode==='selected')return selected.has(a.id)
   if(mode==='new')return !old
   if(mode==='retry')return old&&old.status!=='ok'
   if(mode==='missing')return !old||old.status!=='ok'||old.files?.length<count
   return true
  })
  this.controller=new AbortController()
  let result={total:tasks.length,done:0,ok:0,partial:0,miss:0,error:0,downloaded:0,reason:'',issues:[]},consecutive=0
  try{
   for(let a of tasks){
    const report=stage=>this.notify({name:a.name,stage,total:tasks.length,done:result.done,downloaded:result.downloaded})
    if(this.controller.signal.aborted){result.reason='已停止';break}
    try{
     report('准备读取')
     let data=await this.process(a,count,report,mode==='all'||mode==='selected')
     result[data.status]++;result.downloaded+=data.downloaded;consecutive=0
     if(data.message&&result.issues.length<80)result.issues.push({name:a.name,msg:data.message})
    }catch(e){
     if(this.controller.signal.aborted){result.reason='已停止';break}
     let status=e.missing?'miss':'error',old=stateFor(this.lib,a)
     if(e.status===429)result.reason='站点限流，稍后再试'
     if([401,403].includes(e.status))result.reason='站点拒绝访问，请检查公开接口是否可用'
     const msg=e.missing?e.message:(e.status?'站点返回 HTTP '+e.status:e.message)
     if(result.issues.length<80)result.issues.push({name:a.name,msg})
     this.lib.set('civi:'+a.id,{...old,status,message:msg,sig:signature(a),date:Date.now()})
     await this.lib.attach(a);result[status]++
     consecutive=e.missing?0:consecutive+1
     if(consecutive>=4)result.reason='连续失败，已暂停'
    }
    result.done++
    if(result.reason)break
   }
   return result
  }finally{this.controller=null}
 }
}
module.exports={decodeSource,lookup,safeUrl,Sync,mergeRemote,stateFor,parse,weight,allowedImage,verify,formatImage}

// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const p=require('node:path'),fs=require('node:fs'),f=fs.promises
const {pngInfo,hash,kind}=require('./catalog')
function signature(data){
 try{
 if(data.warnings.length||data.sections.length!==1)return null
 const g=JSON.parse(data.raw.prompt),nodes=Object.values(g)
 if(!nodes.length||nodes.length>350||nodes.some(n=>!n?.class_type||!n.inputs))return null
 const outputs=nodes.filter(n=>/saveimage|previewimage/i.test(n.class_type))
 if(outputs.length!==1||!['SaveImage','PreviewImage'].includes(outputs[0].class_type))return null
 const samplers=nodes.filter(n=>/sampler/i.test(n.class_type))
 if(samplers.length!==1||!['KSampler','KSamplerAdvanced'].includes(samplers[0].class_type))return null
 const k=samplers[0].inputs
 if(!Number.isSafeInteger(k.seed??k.noise_seed)||!Number.isInteger(k.steps)||k.steps<1||!Number.isFinite(k.cfg)||!k.sampler_name||!k.scheduler)return null
 const link=v=>Array.isArray(v)&&g[v[0]]&&Number.isInteger(v[1])
 if(![outputs[0].inputs.images,k.model,k.positive,k.negative,k.latent_image].every(link))return null
 const rows=data.sections[0].rows
 if(!['正向提示词','负向提示词','底模'].every(label=>rows.some(r=>r.label===label&&!/^未解析|^未记录/.test(r.value))))return null
 if(!k.latent_image||!Number.isFinite(k.denoise)&&samplers[0].class_type==='KSampler')return null
 if(data.raw.workflow){
 const wf=JSON.parse(data.raw.workflow)
 if(!Array.isArray(wf.nodes)||!wf.nodes.length||wf.nodes.filter(x=>/^(SaveImage|PreviewImage)$/i.test(x.type)).length>1)return null
 }
 const dims=data.rows.find(x=>x.label==='图片实际尺寸')?.value
 if(!dims||nodes.some(n=>/lora/i.test(n.class_type)&&(!n.inputs.lora_name||!Number.isFinite(n.inputs.strength_model))))return null
 delete k.seed;delete k.noise_seed
 const normal=Object.keys(g).sort().map(id=>[id,g[id].class_type,Object.entries(g[id].inputs).sort(([a],[b])=>a.localeCompare(b))])
 return hash(JSON.stringify([dims,normal]))
 }catch{return null}
}
function workbench(lib,send){
 let worker,serial=0,idle
 const waiting=new Map()
 function compute(file){
 clearTimeout(idle)
 if(!worker){
 const w=worker=new (require('node:worker_threads').Worker)(p.join(__dirname,'burst-worker.js'))
 w.on('message',({id,value})=>{
 waiting.get(id)?.resolve(value);waiting.delete(id)
 if(!waiting.size)idle=setTimeout(()=>{if(worker===w){worker=null;w.terminate()}},6500)
 })
 const failed=()=>{if(worker!==w)return;worker=null;for(const q of waiting.values())q.reject(Error('读取元数据失败'));waiting.clear()}
 w.on('error',failed);w.on('exit',failed)
 }
 return new Promise((resolve,reject)=>{const id=++serial;waiting.set(id,{resolve,reject});worker.postMessage({file,id})})
 }
 const settings=lib.get('studio19',{projects:[],stacks:[],exclude:[],auto:true,watch:'output',ai:false})
 const watchers=new Map(),pending=new Map(),offline=new Set(),paths=new Map(),aiQueue=new Set()
 let epoch=0,draining=false,markTimer,closed=false,missed=0
 const key=file=>p.resolve(file).toLowerCase()
 function roots(){
 return [...lib.roots,...lib.extra].flatMap(r=>r.cat==='comfy'?['output','input'].map(cat=>({...r,cat,base:p.join(r.path,cat)})):['output','input','temp'].includes(r.cat)?[{...r,base:r.path}]:[]).filter(r=>!r.manual&&settings.watch!=='off'&&(r.cat==='temp'?r.preview||r.internal:settings.watch==='both'||settings.watch===r.cat))
 }
 function status(){return {active:watchers.size,offline:offline.size,pending:pending.size,missed,mode:settings.watch}}
 function report(){send('status',status())}
 function scheduleMarks(){
 clearTimeout(markTimer)
 markTimer=setTimeout(()=>marks(epoch).catch(()=>{}),200)
 }
 async function mark(a){
 if(a.cat!=='output'||a.ext!=='png')return
 const id='burst4:'+a.id,sig=[a.time,a.size,a.stamp].join('/')
 const old=lib.get(id,null)
 if(old?.sig===sig){a.burst=old.value;return}
 const value=await compute(a.file)
 lib.set(id,{sig,value});a.burst=value
 }
 async function marks(e){
 if(!settings.auto)return
 let rows=[],t=Date.now()
 for(const a of lib.data.values()){
 if(closed||e!==epoch||lib.busy)return
 if(a.cat!=='output'||a.ext!=='png'||a.burst!==undefined)continue
 try{await mark(a);if(a.burst)rows.push([a.id,a.burst])}catch{}
 if(Date.now()-t>800||rows.length>=500){if(rows.length)send('marks',rows);rows=[];t=Date.now();await new Promise(r=>setTimeout(r,15))}
 }
 if(rows.length)send('marks',rows)
 }
 function queue(r,file,tries=0){
 const rel=p.relative(r.base,file)
 if(!rel||rel.startsWith('..')||p.isAbsolute(rel)||rel.split(p.sep).some(s=>s.startsWith('.')||/^(node_modules|__pycache__|\$recycle.bin|system volume information)$/i.test(s))||/^(thumbs\.db|desktop\.ini|put_.*_here.*)$|\.(part|crdownload|tmp|partial)$/i.test(p.basename(file)))return
 if(pending.size>=12000){missed++;return}
 pending.set(key(file),{r,file,at:Date.now()+850,tries})
 }
 async function walk(r,dir,e){
 if(e!==epoch||closed)return
 const entries=await f.readdir(dir,{withFileTypes:true})
 for(const ent of entries){
 if(e!==epoch||closed)return
 if(ent.isSymbolicLink()||ent.name.startsWith('.')||/^(node_modules|__pycache__|\$recycle.bin|system volume information)$/i.test(ent.name))continue
 const path=p.join(dir,ent.name)
 if(ent.isDirectory())await walk(r,path,e);else if(ent.isFile()&&!pending.has(key(path)))queue(r,path)
 }
 }
 async function pruneTemp(r){
 if(!r.preview||closed||lib.busy)return
 const parent=await f.stat(p.dirname(r.base)).catch(()=>null)
 if(!parent||!await f.stat(r.base).then(()=>false,err=>err.code==='ENOENT'))return
 const remove=[]
 for(const [k,a] of paths)if(a.cat==='temp'&&a.source===r.path){paths.delete(k);lib.data.delete(a.id);remove.push(a.id)}
 if(remove.length)send('patch',{remove,add:[]})
 }
 function dropWatcher(r){
 pruneTemp(r).catch(()=>{})
 watchers.get(r.base)?.close();watchers.delete(r.base);offline.add(r.base);report()
 }
 async function connect(r,e){
 if(e!==epoch||closed||watchers.has(r.base))return
 try{
 const watcher=fs.watch(r.base,{recursive:true},(_,n)=>{
 if(e!==epoch||closed)return
 if(!n){missed++;dropWatcher(r);return}
 queue(r,p.join(r.base,String(n)))
 })
 watcher.on('error',()=>{if(e===epoch&&watchers.get(r.base)===watcher)dropWatcher(r)});watchers.set(r.base,watcher)
 if(offline.delete(r.base)){
 await walk(r,r.base,e)
 for(const a of paths.values())if(key(a.file).startsWith(key(r.base)+p.sep))queue(r,a.file)
 }
 }catch{dropWatcher(r)}
 report()
 }
 function reset(preserve=true){
 const keep=preserve?[...pending.values()]:[]
 epoch++
 for(const w of watchers.values())w.close()
 watchers.clear();pending.clear();offline.clear();paths.clear();missed=0
 for(const a of lib.data.values())if(['output','input','temp'].includes(a.cat))paths.set(key(a.file),a)
 for(const r of roots()){connect(r,epoch);for(const q of keep)if(q.r.base===r.base)queue(r,q.file)}
 report();scheduleMarks()
 }
 async function validPNG(file,size){
 const handle=await f.open(file,'r')
 try{let b=Buffer.alloc(12);await handle.read(b,0,12,Math.max(0,size-12));return b.toString('ascii',4,8)==='IEND'}finally{await handle.close()}
 }
 async function drain(){
 if(draining||lib.busy||closed||!pending.size)return
 draining=true
 const e=epoch,changes=new Map(),removed=new Set(),now=Date.now()
 try{
 let count=0
 for(const [k,q] of pending){
 if(e!==epoch||lib.busy||count>=40)break
 if(now<q.at)continue
 pending.delete(k);count++
 const {file,r}=q
 try{
 const st=await f.lstat(file).catch(err=>{if(err.code==='ENOENT')return null;throw err})
 if(!st){
 if(!q.probe){q.probe='missing';q.at=Date.now()+1200;pending.set(k,q);continue}
 try{await f.access(r.base)}catch{dropWatcher(r);continue}
 if(e!==epoch||lib.busy)return
 for(const [path,a] of (paths.has(k)?[[k,paths.get(k)]]:paths))if(path===k||path.startsWith(k+p.sep)){
 paths.delete(path)
 if(lib.data.get(a.id)===a){lib.data.delete(a.id);removed.add(a.id);changes.delete(a.id)}
 }
 continue
 }
 if(st.isSymbolicLink()||key(await f.realpath(file))!==k)continue
 if(st.isDirectory()){await walk(r,file,e);continue}
 if(!st.isFile()||r.preview&&kind(file)!=='image')continue
 const sig=[st.size,st.mtimeMs,st.ctimeMs].join('/'),old=paths.get(k)
 if(old?.stamp===sig&&old.file===file)continue
 if(!st.size||q.probe!==sig||(/\.png$/i.test(file)&&!await validPNG(file,st.size))){
 if(q.tries++<22&&!pending.has(k)){q.probe=sig;q.at=Date.now()+900;pending.set(k,q)}else missed++
 continue
 }
 if(lib.busy||e!==epoch)return
 const a=await lib.liveAsset(file,st,r)
 if(settings.auto)await mark(a).catch(()=>{missed++})
 if(lib.busy||e!==epoch)return
 if(pending.has(k))continue
 if(old&&old.id!==a.id){removed.add(old.id);lib.data.delete(old.id);changes.delete(old.id)}
 const was=lib.data.get(a.id)
 if(was&&key(was.file)!==k)paths.delete(key(was.file))
 paths.set(k,a);lib.data.set(a.id,a);changes.set(a.id,a);removed.delete(a.id)
 if(settings.ai&&a.type==='image'&&r.cat!=='temp')aiQueue.add(a.id)
 }catch{if(q.tries<5&&!pending.has(k))queue(r,file,q.tries+1);else missed++}
 }
 }finally{
 draining=false
 if(e===epoch&&(removed.size||changes.size)){
 send('patch',{remove:[...removed],add:lib.list([...changes.values()]).items})
 }
 report()
 }
 }
 const tick=setInterval(()=>drain().catch(()=>{missed++}),400)
 const retry=setInterval(async()=>{for(const r of roots()){
 if(!watchers.has(r.base))await connect(r,epoch)
 else try{await f.access(r.base)}catch{dropWatcher(r)}
 }},15000)
 function save(q){
 const ids=[...new Set((q.ids||[]).filter(id=>lib.data.has(id)))]
 const project=settings.projects.find(x=>x.id===q.id)
 const uuid=()=>require('node:crypto').randomUUID()
 switch(q.mode){
 case 'config':
 if(['off','output','both'].includes(q.watch))settings.watch=q.watch
 if(typeof q.auto==='boolean')settings.auto=q.auto
 if(typeof q.ai==='boolean')settings.ai=q.ai
 if(!settings.ai)aiQueue.clear()
 reset(true);break
 case 'edit':{
 const name=String(q.name||'').trim().slice(0,70)
 if(!name)throw Error('请输入项目名称')
 const data={name,desc:String(q.desc||'').slice(0,2000)}
 if(project)Object.assign(project,data)
 else settings.projects.push({...data,id:uuid(),ids,cover:null})
 break}
 case 'delete':settings.projects=settings.projects.filter(x=>x!==project);break
 case 'add':project.ids=[...new Set([...project.ids,...ids])];break
 case 'remove':{const set=new Set(q.ids);project.ids=project.ids.filter(id=>!set.has(id));if(set.has(project.cover))project.cover=null;break}
 case 'cover':if(project.ids.includes(ids[0]))project.cover=ids[0];break
 case 'unstack':case 'stack':{
 const set=new Set(ids)
 if(q.mode==='stack'&&(ids.length<2||ids.some(id=>{const a=lib.data.get(id);return a.cat!=='output'||a.type!=='image'})))throw Error('请选择至少两张生成作品')
 settings.stacks=settings.stacks.map(g=>({...g,ids:g.ids.filter(id=>!set.has(id))})).filter(g=>g.ids.length>1)
 settings.exclude=[...new Set([...settings.exclude,...ids])]
 if(q.mode==='stack')settings.stacks.push({id:uuid(),ids,cover:ids[0]})
 break}
 case 'restore':settings.exclude=[];settings.stacks=[];break
 default:throw Error('无效操作')
 }
 lib.set('studio19',settings);return settings
 }
 return {settings,status,reset,save,aiQueue,close(){closed=true;clearTimeout(idle);worker?.terminate();epoch++;clearInterval(tick);clearInterval(retry);clearTimeout(markTimer);for(const w of watchers.values())w.close()}}
}
module.exports={workbench,signature}


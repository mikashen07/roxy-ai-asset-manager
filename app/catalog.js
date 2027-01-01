// SPDX-License-Identifier: GPL-3.0-only
const fs=require('node:fs'), f=fs.promises, p=require('node:path'),crypto=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const model=['loras','checkpoints','diffusion_models','vae','controlnet','text_encoders','clip_vision','upscale_models','embeddings','other']
const {mergeRemote}=require('./civitai')
const {Organizer}=require('./organize')
const {Identity,digest,sample}=require('./identity')
const {workflowInfo}=require('./workflow-meta')
const names=['LoRA','底模','扩散模型','VAE','ControlNet','文本编码器','视觉编码器','放大模型','嵌入向量','其他模型','生成作品','通用素材','输入素材','临时预览','工作流','编辑区']
const cats=[...model,'output','assets','input','temp','workflows','edits']
const ext=a=>p.extname(a).slice(1).toLowerCase()
const formats=require('./formats')
function kind(a){
 const known=formats.get(a);if(known)return known.kind
 const e=ext(a)
 for(const [k,v] of Object.entries({
 model:'safetensors ckpt pt pth bin gguf onnx tflite engine sft pt2 pkl pb torchscript params patch npz ggml',doc:'doc docx xls xlsx ppt pptx pdf md txt epub csv json yaml yml toml xml',archive:'zip tar gz 7z rar bz2 xz',design:'ai eps svg blend glb fbx obj kra procreate clip aseprite aep prproj'
 }))if(v.split(' ').includes(e))return k
 return 'other'
}
const lower=x=>x.toLowerCase(),canon=x=>process.platform==='win32'?lower(p.resolve(x)):p.resolve(x)
const hash=x=>crypto.createHash('sha256').update(x).digest('hex').slice(0,24)
const join=p.join, clean=s=>typeof s==='string'?s.trim().slice(0,65536):''
const text=async file=>{try{if((await f.stat(file)).size<=1024*1024)return (await f.readFile(file,'utf8')).replace(/^\uFEFF/,'').trim().slice(0,65536)}catch{}return ''}
async function safeMeta(file){
 let h
 try{h=await f.open(file,'r');let b=Buffer.alloc(8);await h.read(b,0,8,0)
 let n=Number(b.readBigUInt64LE());if(n>4194304||n<2)return {}
 let head=Buffer.alloc(n);await h.read(head,0,n,8);const header=JSON.parse(head.toString()),a=header.__metadata__||{}
 const kinds=[...new Set(Object.entries(header).filter(([k])=>k!=='__metadata__').map(([,v])=>v?.dtype).filter(x=>typeof x==='string'&&/^[a-z0-9_]{1,16}$/i.test(x)))]
 const num=Object.values(header).reduce((n,v)=>n+(Array.isArray(v?.shape)?v.shape.reduce((a,b)=>a*b,1):0),0)
 return {architecture:clean(a['modelspec.architecture']),precision:kinds.slice(0,5).join(' / '),params:Number.isSafeInteger(num)&&num>0?String(num)+' 参数':'',usage:clean(a['modelspec.usage_hint']),control:clean(a.control_type||a['modelspec.control_type']),modelVersion:clean(a['modelspec.version']),scale:clean(a['modelspec.scale']),author:clean(a['modelspec.author']),base:clean(a.ss_base_model_version||a['modelspec.architecture']||a.ss_sd_model_name),desc:clean(a['modelspec.description']),trigger:clean(a['modelspec.trigger_phrase']),title:clean(a['modelspec.title'])}
 }catch{return {}}finally{if(h)await h.close()}
}
function decodeSide(s){
 try{let o=JSON.parse(s),a=o.modelVersion||o
 return {author:clean(a.creator?.username||o.creator?.username||o.author),base:clean(a.baseModel||o.base_model),trigger:Array.isArray(a.trainedWords)?a.trainedWords.join(', '):clean(o.trigger),desc:clean(a.description||o.model?.description||o.description).replace(/<br\s*\/?\s*>|<\/p>/gi,'\n').replace(/<[^>]*>/g,'').replaceAll('&amp;','&'),url:clean(o.url)||(a.modelId?'https://civitai.com/models/'+a.modelId:''),title:clean(a.model?.name||o.title),tags:[o.tags,o.model?.tags,a.tags,a.model?.tags].flatMap(l=>Array.isArray(l)?l:[]).map(x=>clean(x?.name||x)).filter((x,i,all)=>x&&all.indexOf(x)===i).join(', ')}
 }catch{return {}}
}
const combo={lora:'loras',lycoris:'loras',checkpoint:'checkpoints',unet:'diffusion_models',clip:'text_encoders',control_net:'controlnet',t2i_adapter:'controlnet',vae_approx:'vae',upscalers:'upscale_models'}
function catName(n){n=lower(n);return model.includes(n)?n:combo[n]||'other'}
function sidecars(base,arr){
 const key=lower(base),pics=[],desc=[]
 for(let a of arr){
  let n=lower(a)
  if(!n.startsWith(key))continue
  let tail=n.slice(key.length)
  if(kind(n)==='image'&&/^(?:[. _-](?:preview|sample|cover|thumb|example|image|预览|效果图|例图|封面))?(?:[. _-]?\d+)?\.[^.]+$/.test(tail)&&!/^\d/.test(tail))pics.push(a)
  if(/^\.(?:civitai\.info|txt|md|json|info|cm-info\.json|description\.txt)$/.test(tail))desc.push(a)
 }
 return {pics:pics.sort(),desc:desc.sort()}
}
function owner(name,known){
 let k=lower(p.parse(name).name)
 if(known.has(k))return k
 for(let i=0;i<4;i++){
  let prev=k
  k=k.replace(/(?:[. _-]+\d+|[ _-]*\(\d+\)|[. _-](?:preview|sample|cover|thumb|example|image|预览|效果图|例图|封面|civitai|description|cm-info)\d*|\.(?:safetensors|ckpt|sft|pt|pth|gguf|bin))$/i,'')
  if(k===prev)return null
  if(known.has(k))return k
 }
 return null
}
async function mediaID(lib,file,stat,legacy){
 const code='asset16:'+legacy,old=lib.get(code,null)
 const sig=[stat.size,stat.mtimeMs,stat.ctimeMs,stat.birthtimeMs,stat.ino].join('/')
 const token=stat.ino&&stat.nlink===1?'move19:'+stat.dev+'/'+stat.ino+'/'+stat.birthtimeMs:null
 const prior=token?lib.get(token,null):null
 if(old?.sig===sig&&(!token||prior?.file===file))return old.id
 const cached=old?.sig===sig?Object.keys(old.ids||{}).find(fp=>old.ids[fp]===old.id):null;const fp=cached||(formats.fullIdentity(file)||stat.size<=33554432?await digest(file):await sample(file,stat.size))
 const after=await f.stat(file)
 if(after.size!==stat.size||after.ctimeMs!==stat.ctimeMs||after.mtimeMs!==stat.mtimeMs)throw Error('文件在扫描中发生变化')
 const ids=old?.ids||{}
 let id=ids[fp]||(!old?legacy:hash(legacy+'/'+fp))
 if(prior&&prior.fp===fp&&canon(prior.file)!==canon(file)){
 const absent=await f.stat(prior.file).then(s=>s.ino!==stat.ino,err=>err.code==='ENOENT')
 if(absent)id=prior.id
 }
 const owner=lib.get('owner19:'+id,null)
 if(owner&&canon(owner)!==canon(file)&&id!==prior?.id&&await f.stat(owner).then(()=>true,()=>false))id=hash(legacy+'/'+fp+'/'+stat.ino)
 if(token)lib.set(token,{file,id,fp})
 lib.set('owner19:'+id,file)
 const folder='folder19:'+id
 if(!lib.get(folder,null))lib.set(folder,p.parse(prior?.id===id?prior.file:file).name.replace(/[^\p{L}\p{N}._ -]/gu,'_').slice(0,44).trim()+'__'+id.slice(0,12))
 ids[fp]=id
 lib.set(code,{sig,id,ids})
 return id
}
async function pngInfo(file){
 const {generationInfo}=require('./generation-meta')
 let h,info={},dimensions=null
 try{h=await f.open(file,'r')
 const b=Buffer.alloc(8);let i=8
 for(let j=0;j<128;j++){
  if((await h.read(b,0,8,i)).bytesRead!==8)break
  let n=b.readUInt32BE(),k=b.toString('ascii',4);if(k==='IEND')break
  if(k==='IHDR'&&n===13){const a=Buffer.alloc(13);if((await h.read(a,0,13,i+8)).bytesRead===13)dimensions={width:a.readUInt32BE(0),height:a.readUInt32BE(4)}}
  if(['tEXt','zTXt','iTXt'].includes(k)&&n>0&&n<=4*1024*1024){
   let a=Buffer.alloc(n);if((await h.read(a,0,n,i+8)).bytesRead!==n)break
   let x=a.indexOf(0),key=x<0?'':a.toString('ascii',0,x)
   if(['prompt','workflow','parameters'].includes(key))try{
    let text=a.subarray(x+1)
    if(k==='zTXt'){if(text[0]!==0)throw Error();text=require('node:zlib').inflateSync(text.subarray(1),{maxOutputLength:4*1024*1024})}
    if(k==='iTXt'){const compressed=text[0]===1;if(text[1]!==0)throw Error();const l=text.indexOf(0,2),t=l<0?-1:text.indexOf(0,l+1);if(t<0)throw Error();text=text.subarray(t+1);if(compressed)text=require('node:zlib').inflateSync(text,{maxOutputLength:4*1024*1024})}
    info[key]=text.toString('utf8')
   }catch{}
  }
  i+=12+n
 }
 }catch{}finally{if(h)await h.close()}
 return generationInfo(info,dimensions,p.basename(file))
}
class Catalog{
 constructor(dir){
 this.dir=p.resolve(dir);this.roots=cats.map((cat,i)=>({cat,path:join(this.dir,i<10?'模型':'素材',i<10?cat:names[i]),internal:true}))
 this.pics=join(this.dir,'例图');this.notes=join(this.dir,'介绍');this.cache=join(this.dir,'缩略图')
 for(let x of [...this.roots.map(r=>r.path),this.pics,this.notes,this.cache])fs.mkdirSync(x,{recursive:true})
 this.db=new DatabaseSync(join(this.dir,'Roxy.sqlite'))
 this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT NOT NULL);')
 this.read=this.db.prepare('SELECT v FROM kv WHERE k=?');this.write=this.db.prepare('INSERT OR REPLACE INTO kv VALUES(?,?)')
 this.hidden=new Set(this.get('hidden20',[]));this.org=new Organizer(this);this.identity=new Identity(this);this.extra=this.get('sources',[]);this.data=new Map();this.errors=[];this.busy=false
 }
 get(key,d={}){let a=this.read.get(key);return a?JSON.parse(a.v):d}
 set(key,v){this.write.run(key,JSON.stringify(v))}
 async add(path,cat){
 if(![...cats,'comfy','models','ref_images','ref_notes'].includes(cat))throw Error('请选择目录类型')
 path=await f.realpath(path)
 if(canon(path)===canon(this.dir)||canon(path).startsWith(canon(this.dir)+p.sep))throw Error('馆内目录已由图书馆自动管理，请添加外部文件夹')
 if(!(await f.stat(path)).isDirectory())throw Error('请选择文件夹')
 if(cat==='comfy'){
  if(!fs.existsSync(join(path,'models'))&&fs.existsSync(join(path,'ComfyUI','models')))path=join(path,'ComfyUI')
  if(!fs.existsSync(join(path,'models'))&&!fs.existsSync(join(path,'output'))&&!fs.existsSync(join(path,'input')))throw Error('未找到 models、input 或 output，请选 ComfyUI 根目录，或切换为单独的目录类型。')
 }
 if([...this.roots,...this.extra].some(x=>canon(x.path)===canon(path)&&(x.internal||x.cat===cat)))throw Error('此文件夹已经在索引中')
 this.extra.push({path,cat});this.set('sources',this.extra)
 }
 remove(path){this.extra=this.extra.filter(x=>x.path!==path);this.set('sources',this.extra)}
 folder(a){if(a.folderKey)return a.folderKey;return a.name.replace(/[^\p{L}\p{N}._ -]/gu,'_').slice(0,44).trim()+'__'+a.id.slice(0,12)}
 dirs(a){const key=this.folder(a);return [join(this.pics,key),join(this.notes,key)]}
 async attach(a){
 let [pics,notes]=this.dirs(a)
 let add=(fs.existsSync(pics)?await f.readdir(pics,{withFileTypes:true}).catch(()=>[]):[]).filter(t=>t.isFile()&&kind(t.name)==='image').map(t=>join(pics,t.name)).sort()
 const user=this.get('note'+a.id)
 if(user.localCover)user.cover=join(pics,p.basename(user.localCover))
 a.meta={...a.auto,...user}
 const doc=join(notes,'作者介绍.txt')
 if(fs.existsSync(doc))a.meta.desc=await text(doc)
 const extraNotes=await f.readdir(notes,{withFileTypes:true}).catch(()=>[])
 const parts=[]
 for(const x of extraNotes.filter(x=>x.isFile()&&/^补充-.*\.(txt|md)$/i.test(x.name))){
  const s=await text(join(notes,x.name));if(s)parts.push('【'+x.name+'】\n'+s)
 }
 a.supplementalNotes=parts.slice(0,100)
 const refs=this.refsByName?.get(lower(a.name))||[],refPics=[]
 a.referenceAmbiguous=a.type==='model'&&(this.modelNameCounts?.get(lower(a.name))||0)>1
 if(a.type==='model'&&!a.referenceAmbiguous){
  const key=lower(a.name)
  for(const ref of refs){
   if(ref.cat==='ref_images')refPics.push(ref.file)
   if(ref.cat==='ref_notes'&&!a.meta.desc){const s=await text(ref.file);if(s)a.meta.desc=s}
  }
 }
 const remote=a.cat==='loras'?mergeRemote(this,a,user,pics):[]
 const info21=a.type==='model'?this.get('repo21:'+a.id,null):null
 a.repo21=null
 if(info21?.sig===[a.file,a.size,a.time].join('|')){
 const st=await f.stat(a.file).catch(()=>null)
 if(st&&info21.stamp===[st.dev,st.ino,st.ctimeMs].join('/'))a.repo21=info21
 }
 if(a.repo21?.exact)for(const k of ['title','author','base','trigger','desc','url'])if(!a.meta[k]&&!Object.hasOwn(user,k)&&a.repo21.fields[k])a.meta[k]=a.repo21.fields[k]
 a.images=[...new Set([...add,...a.near,...refPics,...remote,...(a.type==='image'?[a.file]:[])])]
 const skip=new Set(this.get('skipPics20:'+a.id,[]))
 a.images=a.images.filter(file=>canon(file)===canon(a.file)||!skip.has(canon(file)))
 if(a.meta.cover&&!a.images.includes(a.meta.cover))delete a.meta.cover
 if(a.images.includes(a.meta.cover))a.images.unshift(...a.images.splice(a.images.indexOf(a.meta.cover),1))
 a.pg13Cover=!!(a.images[0]&&remote.includes(a.images[0])&&a.cloud?.fileGrades?.[p.basename(a.images[0])]===2)
 a.site216=a.images.map(file=>remote.includes(file)?({1:'PG',2:'PG-13'}[a.cloud?.fileGrades?.[p.basename(file)]]||''):'')
 await this.local216(a)
 this.org.assign(a);a.fav=!!this.get('fav'+a.id,false)
 }
 async local216(a,change){
 while(this.pending216)await this.pending216.catch(()=>{})
 const job=this.apply216(a,change)
 if(change)this.pending216=job
 try{return await job}finally{if(this.pending216===job)this.pending216=null}
 }
 async apply216(a,change){
 const key='localRatings216:'+a.id,db=this.get(key,{}),labels=['','PG','PG-13','R','X','XXX']
 const chosen=new Set(change?.files||[])
 if(change&&(!labels.includes(change.grade)||!chosen.size||chosen.size>a.images.length||[...chosen].some(file=>!a.images.includes(file)||a.type!=='image'&&canon(file)===canon(a.file))))throw Error('请重新选择效果图')
 const images=a.images,out=images.map(()=>''),levels={}
 for(const [i,file] of images.entries()){
 const path=canon(file)
 if(!chosen.has(file)&&!db[path])continue
 const st=await f.stat(file,{bigint:true}).catch(()=>null)
 if(!st?.isFile()){if(chosen.has(file))throw Error('效果图已移动，请刷新后重试');continue}
 const sig=[st.dev,st.ino,st.size,st.mtimeNs].join('/')
 if(chosen.has(file)){
 if(a.type==='image'&&file===a.file&&(Number(st.size)!==a.size||Math.trunc(Number(st.mtimeMs))!==Math.trunc(a.time)))throw Error('原图已变化，请刷新后重试')
 if(change.grade)db[path]={sig,grade:change.grade};else delete db[path]
 }
 if(db[path]?.sig===sig&&labels.includes(db[path].grade))out[i]=db[path].grade
 }
 if(images!==a.images)throw Error('效果图已变化，请重试')
 for(let i=0;i<out.length;i++){
 const n=Math.max(labels.indexOf(out[i]),labels.indexOf(a.site216?.[i]))
 if(n>=2)levels[i]=labels[n]
 }
 if(change)this.set(key,db)
 a.local216=out;a.levels216=levels
 return {local216:out,levels216:levels}
 }
 async save(a,data){
 const [pics,notes]=this.dirs(a);await f.mkdir(notes,{recursive:true});await f.mkdir(pics,{recursive:true})
 let m={}
 for(let k of ['title','author','tags','base','trigger','url','desc'])m[k]=clean(data[k])
 if(a.images.includes(data.cover)){
  m.cover=data.cover
  if(p.dirname(data.cover)===pics)m.localCover=p.basename(data.cover)
 }
 await f.writeFile(join(notes,'作者介绍.txt'),m.desc,'utf8')
 await f.writeFile(join(notes,'资料.json'),JSON.stringify({...m,file:a.file},null,2),'utf8')
 this.set('note'+a.id,m);await this.attach(a)
 }
 async addPics(a,files){
 let dest=this.dirs(a)[0];await f.mkdir(dest,{recursive:true})
 const index=new Map(),fingerprints=new Map()
 async function fingerprint(file){
 const key=canon(file)
 if(!fingerprints.has(key))fingerprints.set(key,await digest(file))
 return fingerprints.get(key)
 }
 for(const file of new Set([a.file,...a.images])){
 const st=await f.stat(file).catch(()=>null);if(!st?.isFile())continue
 if(!index.has(st.size))index.set(st.size,[])
 index.get(st.size).push(file)
 }
 for(let file of files){
  if(kind(file)!=='image'||!(await f.stat(file)).isFile())continue
  const {size}=await f.stat(file),seen=index.get(size)||[]
 const hidden=new Set(this.get('skipPics20:'+a.id,[]))
 if(hidden.has(canon(file))){hidden.delete(canon(file));this.set('skipPics20:'+a.id,[...hidden]);continue}
 let duplicate=false
 for(const prior of seen)if(canon(file)===canon(prior)||await fingerprint(file)===await fingerprint(prior)){duplicate=true;break}
 if(duplicate)continue
 let target=join(dest,p.basename(file))
  if(canon(file)===canon(target))continue
  if(fs.existsSync(target)){
    if((await f.stat(target)).size===size&&await equalFiles(target,file)){
 hidden.delete(canon(target));this.set('skipPics20:'+a.id,[...hidden]);continue
 }
    target=join(dest,Date.now()+'-'+p.basename(file))
  }
  await f.copyFile(file,target,fs.constants.COPYFILE_EXCL);seen.push(target);index.set(size,seen)
 }
 await this.attach(a)
 }
 async scan(status=()=>{}){
 if(this.busy)throw Error('正在刷新索引，请稍等')
 this.busy=true;this.cancelScan=false
 this.identity.begin()
 this.referenceIndex=[]
 const visitRefs=async(dir,cat,depth=0)=>{
  if(this.cancelScan||depth>20||this.referenceIndex.length>=20000)return
  for(const e of await f.readdir(dir,{withFileTypes:true}).catch(()=>[])){
   if(e.isSymbolicLink()||e.name.startsWith('.'))continue
   const file=join(dir,e.name)
   if(e.isDirectory())await visitRefs(file,cat,depth+1)
   else if(e.isFile()&&(cat==='ref_images'?kind(e.name)==='image':/\.(txt|md)$/i.test(e.name)))this.referenceIndex.push({file,cat})
  }
 }
 for(const r of this.extra.filter(r=>['ref_images','ref_notes'].includes(r.cat)))await visitRefs(r.path,r.cat)
 const map=new Map(),errors=[],counts={},seen=new Set(),visited=new Set(),now=Date.now()
 const visit=async(dir,cat,r,depth=0)=>{
 if(depth>80){errors.push(dir+'（层级过深）');return}
 const mod=model.includes(cat)||cat==='models'
 if(mod){
  let real=await f.realpath(dir).catch(()=>null)
  if(!real){errors.push(dir+'（路径或链接不可用）');return}
  const key=canon(real)
  if(!r.internal&&(key===canon(this.dir)||key.startsWith(canon(this.dir)+p.sep)))return
  if(visited.has(key))return
  visited.add(key)
  dir=real
 }
 let files
 try{files=await f.readdir(dir,{withFileTypes:true})}catch(e){errors.push(dir);return}
 let arr=files.filter(t=>t.isFile()).map(t=>t.name)
 let single=false
 let sideMap=new Map()
 if(mod){
  const byName=new Map(files.filter(x=>(x.isFile()||x.isSymbolicLink())&&kind(x.name)==='model').map(x=>x.name).map(x=>[lower(p.parse(x).name),[]]))
  single=byName.size===1
  for(let a of arr){
   const chosen=owner(a,byName)
   if(chosen)byName.get(chosen).push(a)
  }
  sideMap=byName
 }
 for(let item of files){
 if(this.cancelScan)throw Error('已停止刷新，保留上次索引')
 let n=item.name,file=join(dir,n)
 if(n.startsWith('.')||/^thumbs\.db$|^desktop\.ini$|^put_.*_here$|\.part$|\.crdownload$/i.test(n))continue
 let entry=item
 if(item.isSymbolicLink()){
   if(!mod)continue
   try{
     const real=await f.realpath(file)
     if(canon(real)===canon(p.parse(real).root)||real.startsWith('\\\\')||canon(real).startsWith(canon(this.dir)+p.sep)){errors.push(file+'（链接范围不适用）');continue}
     entry=await f.stat(real);file=real
   }catch{errors.push(file+'（链接目标不可读）');continue}
 }
 if(entry.isDirectory()){
  if(['node_modules','$recycle.bin','system volume information','__pycache__'].includes(lower(n))||canon(file)===canon(this.dir))continue
  await visit(file,cat==='models'?catName(n):cat,r,depth+1);continue
 }
 if(r.preview&&kind(file)!=='image')continue
 if(!entry.isFile()||mod&&kind(n)!=='model'||cat==='workflows'&&ext(n)!=='json')continue
 let key=canon(file)
 if(seen.has(key))continue
 try{
 let stat=await f.stat(file),name=p.parse(n).name
 let id=hash(r.internal?'local/'+p.relative(this.dir,file).split(p.sep).join('/'):key),identity=null,wf=null
 if(cat==='workflows'){wf=await workflowInfo(file);if(!wf)continue}
 if(!mod&&!wf)id=await mediaID(this,file,stat,id)
 if(mod||wf){identity=await this.identity.assign(file,stat,name,id);id=identity.id}
 let a={id,file,name,ext:ext(n),type:kind(n),size:stat.size,time:stat.mtimeMs,cat:cat==='models'?'other':cat,source:r.path,internal:!!r.internal,auto:{},near:[],folderKey:identity?.folder,workflow:wf}
 if(!mod&&!wf){a.folderKey=this.get('folder19:'+id,null);a.stamp=[stat.size,stat.mtimeMs,stat.ctimeMs].join('/')}
 let prev=this.get('reg'+id,null);a.added=prev?.added||now
 if(mod){
  const sides=sideMap.get(lower(name))||[]
  const pics=sides.filter(n=>kind(n)==='image').sort(),desc=sides.filter(n=>/\.(?:txt|md|info|json)$/i.test(n)).sort()
  // Only infer arbitrary sibling files when the nested folder contains one model.
  // A multi-model directory remains strictly name-matched, avoiding false associations.
  const singleFolder=cat==='loras'&&canon(dir)!==canon(r.path)&&single
  if(singleFolder){
   for(const n of arr){
    if(!sides.includes(n)&&lower(n).startsWith(lower(name)+'.'))continue
    if(kind(n)==='image'&&!pics.includes(n))pics.push(n)
    if(/\.(?:txt|md)$/i.test(n)&&!desc.includes(n))desc.push(n)
   }
  }
  a.near=pics.map(x=>join(dir,x))
  const sig=stat.size+'-'+stat.mtimeMs
  let val=prev?.sig===sig&&prev.schema21?prev.header:(a.ext==='safetensors'?await safeMeta(file):{})
  if(prev?.sig!==sig||!prev.schema21)this.set('reg'+id,{schema21:true,added:a.added,sig,header:val})
  a.auto={...val}
  const localDescriptions=[]
  for(let doc of desc){
   const s=await text(join(dir,doc))
   if(/\.(md|txt)$/i.test(doc)){if(s)localDescriptions.push({name:doc,text:s})}
   else for(const [k,v] of Object.entries(decodeSide(s)))if(v)a.auto[k]=v
  }
  if(localDescriptions.length){
   localDescriptions.sort((a,b)=>Number(/中文|翻译|translation/i.test(b.name))-Number(/中文|翻译|translation/i.test(a.name)))
   a.auto.desc=localDescriptions.length===1?localDescriptions[0].text:localDescriptions.map(a=>'【'+a.name+'】\n'+a.text).join('\n\n').slice(0,65536)
  }
  if(singleFolder&&!a.auto.title)a.auto.title=p.basename(dir)
  a.docs=desc
 }else if(!prev)this.set('reg'+id,{added:now})
 seen.add(key);map.set(id,a);counts[r.path]=(counts[r.path]||0)+1
 if(map.size%100===0)status(map.size)
 }catch(e){errors.push(file)}
 }
 }
 try{
 let order=c=>model.includes(c)?0:c==='models'?1:c==='comfy'?2:['input','output','temp'].includes(c)?3:4
 for(let r of [...this.roots,...this.extra].filter(r=>!['ref_images','ref_notes'].includes(r.cat)).sort((a,b)=>order(a.cat)-order(b.cat)||b.path.length-a.path.length)){
 if(r.cat==='comfy'){
  let ok=false
  for(let part of ['models','output','input'])if(fs.existsSync(join(r.path,part))){ok=true;await visit(join(r.path,part),part,r)}
  if(!ok)errors.push(r.path)
 }else await visit(r.path,r.cat,r)
 }
 this.modelNameCounts=new Map()
 for(const a of map.values())if(a.type==='model')this.modelNameCounts.set(lower(a.name),(this.modelNameCounts.get(lower(a.name))||0)+1)
 this.refsByName=new Map()
 for(const ref of this.referenceIndex){
  const folder=lower(p.basename(p.dirname(ref.file)))
  const chosen=owner(p.basename(ref.file),this.modelNameCounts)||(this.modelNameCounts.has(folder)?folder:null)
  if(!chosen)continue
  if(!this.refsByName.has(chosen))this.refsByName.set(chosen,[])
  this.refsByName.get(chosen).push(ref)
 }
 for(const a of map.values()){
 if(this.cancelScan)throw Error('已停止刷新，保留上次索引')
 try{await this.attach(a)}catch{errors.push(a.file);map.delete(a.id)}
 }
 if(this.cancelScan)throw Error('已停止刷新，保留上次索引')
 for(const old of this.data.values())if(['output','input'].includes(old.cat)&&!map.has(old.id)&&errors.some(e=>String(e).toLowerCase().startsWith(old.source.toLowerCase()))&&[...this.roots,...this.extra].some(r=>r.path===old.source))map.set(old.id,old)
 this.identity.finish()
 this.data=map;this.counts=counts;this.errors=errors
 }finally{this.busy=false}
 }
 async liveAsset(file,stat,r){
 const id=await mediaID(this,file,stat,hash(r.internal?'local/'+p.relative(this.dir,file).split(p.sep).join('/'):canon(file)))
 const prev=this.get('reg'+id,null),added=prev?.added||Date.now()
 if(!prev)this.set('reg'+id,{added})
 const a={id,file,added,name:p.parse(file).name,ext:ext(file),type:kind(file),size:stat.size,time:stat.mtimeMs,stamp:[stat.size,stat.mtimeMs,stat.ctimeMs].join('/'),cat:r.cat,source:r.path,internal:!!r.internal,auto:{},near:[],folderKey:this.get('folder19:'+id,null)}
 await this.attach(a);return a
 }
 list(rows=this.data.values()){
 return {syncPrefs:this.get('syncPrefs',{count:1,auto:false}),groups:this.org.groups,dir:this.dir,pics:this.pics,notes:this.notes,yaml:this.yaml(),roots:[...this.roots,...this.extra].map(r=>({...r,count:['ref_images','ref_notes'].includes(r.cat)?(this.referenceIndex||[]).filter(x=>canon(x.file).startsWith(canon(r.path)+p.sep)).length:this.counts?.[r.path]||0})),errors:this.errors,items:[...rows].filter(a=>!this.hidden.has(a.id)).map(a=>({id:a.id,burst:a.burst,levels216:a.levels216,cloudStatus:a.cloud?.status||'new',cloudMessage:a.cloud?.message,cloudImages:a.cloud?.files?.length||0,version:a.cloud?.version,weight:a.cloud?.weight?.value,groups:a.groups,explicit:a.explicit,name:a.name,title:a.meta.title||a.name,type:a.type,cat:a.cat,size:a.size,ext:a.ext,time:a.time,added:a.added,count:a.images.length,author:a.meta.author,base:a.meta.base,tags:a.meta.tags,trigger:a.meta.trigger,fav:a.fav,internal:a.internal,workflow:a.workflow,source:a.source,sub:p.dirname(p.relative(a.source,a.file))}))}
 }
 yaml(){
 let out='roxy_library:\n    base_path: '+JSON.stringify(this.dir.replaceAll('\\','/'))+'\n'
 for(let k of model.slice(0,-1))out+='    '+k+': 模型/'+k+'/\n'
 return out
 }
}
async function equalFiles(a,b){
 async function digest(file){let h=crypto.createHash('sha256');for await(let c of fs.createReadStream(file))h.update(c);return h.digest('hex')}
 return await digest(a)===await digest(b)
}
module.exports={Catalog,kind,hash,pngInfo,model,cats}

async function duplicates(lib,update=()=>{},canceled=()=>false){
 const sizes=new Map(),same=[]
 for(const a of lib.data.values()){
  if(a.type!=='model'||a.size===0)continue
  if(!sizes.has(a.size))sizes.set(a.size,[])
  sizes.get(a.size).push(a)
 }
 let candidates=[...sizes.values()].filter(g=>g.length>1).flat()
 const total=candidates.reduce((s,a)=>s+a.size,0)
 let done=0,failed=0,last=0
 let hashes=new Map()
 for(let a of candidates){
  const start=done
  try{
   let h=crypto.createHash('sha256')
   for await(const c of fs.createReadStream(a.file,{highWaterMark:1048576})){
    if(canceled())return null
    h.update(c);done+=c.length
    if(Date.now()-last>200){last=Date.now();update({total,done,name:a.name})}
   }
   let s=await f.stat(a.file)
   if(s.size!==a.size||s.mtimeMs!==a.time)throw Error()
   let id=h.digest('hex')
   if(!hashes.has(id))hashes.set(id,[])
   hashes.get(id).push({file:a.file,id:a.id,size:a.size})
  }catch{failed++;done=start+a.size}
 }
 for(let g of hashes.values())if(g.length>1)same.push(g)
 return {same,failed}
}
module.exports.duplicates=duplicates

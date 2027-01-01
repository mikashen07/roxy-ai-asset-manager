// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const fs=require('node:fs'),f=fs.promises,p=require('node:path'),crypto=require('node:crypto')
const {kind,model}=require('./catalog')
const {workflowInfo}=require('./workflow-meta')
const {pipeline}=require('node:stream/promises'),{Transform}=require('node:stream')
const cats=[...model,'workflows','input','output','assets','temp']
const label={loras:'LoRA',checkpoints:'底模',diffusion_models:'扩散模型',vae:'VAE',controlnet:'ControlNet',text_encoders:'文本编码器',clip_vision:'视觉编码器',upscale_models:'放大模型',embeddings:'嵌入向量',other:'其他模型',workflows:'工作流',input:'输入素材',output:'生成作品',assets:'通用素材',temp:'临时预览'}
const key=x=>p.resolve(x).toLowerCase()
const inside=(a,b)=>key(a)===key(b)||key(a).startsWith(key(b)+p.sep)
const denied=/\.(exe|com|msi|dll|bat|cmd|ps1|vbs|scr|lnk|url)$/i
async function fileCheck(file){
 if(typeof file!=='string'||!p.isAbsolute(file)||denied.test(file))throw Error('不支持此文件类型或路径')
 const st=await f.lstat(file)
 if(!st.isFile()||st.isSymbolicLink())throw Error('仅接收普通文件，不接收文件夹或链接')
 return {file:await f.realpath(file),size:st.size}
}
async function workflow(file){return !!(await workflowInfo(file))}
async function guess(file,tab){
 const k=kind(file)
 if(await workflow(file))return 'workflows'
 if(k==='model'){
  const parts=key(file).split(p.sep),name=p.basename(file).toLowerCase()
  for(const c of model)if(parts.slice(0,-1).includes(c))return c
  if(/lora|lycoris/.test(name))return 'loras'
  if(/vae/.test(name))return 'vae'
  if(/controlnet/.test(name))return 'controlnet'
  if(/upscal|esrgan|animesharp/.test(name))return 'upscale_models'
  if(/\.ckpt$/i.test(name))return 'checkpoints'
  if(/\.safetensors$/i.test(name)){
   let h
   try{h=await f.open(file,'r');const b=Buffer.alloc(8);await h.read(b,0,8,0);const n=Number(b.readBigUInt64LE())
    if(n>0&&n<=4*1024*1024){const head=Buffer.alloc(n);await h.read(head,0,n,8);const j=JSON.parse(head.toString());if(Object.keys(j).some(x=>/lora[_\.]|\.lora_[ab]|\.lora_(up|down)|lokr_|hada_w/.test(x))||j.__metadata__?.ss_network_module)return 'loras'}
   }catch{}finally{if(h)await h.close()}
  }
  return model.includes(tab)?tab:'other'
 }
 return ['input','output','temp','assets'].includes(tab)?tab:'assets'
}
function destinations(lib,cat){
 const list=[],add=(dir,internal=false)=>{if(fs.existsSync(dir)&&fs.statSync(dir).isDirectory()&&!list.some(x=>key(x.path)===key(dir)))list.push({path:dir,internal})}
 // Prefer explicitly indexed category, then the model root, then the shared root.
 for(const r of lib.extra.filter(r=>r.cat===cat))add(r.path)
 for(const r of lib.extra.filter(r=>r.cat==='models'))if(model.includes(cat))add(p.join(r.path,cat))
 for(const r of lib.extra.filter(r=>r.cat==='comfy')){
  if(model.includes(cat))add(p.join(r.path,'models',cat))
  if(['input','output','temp'].includes(cat))add(p.join(r.path,cat))
 }
 const local=lib.roots.find(r=>r.cat===cat);if(local)add(local.path,true)
 return list
}
async function previewImport(lib,files,tab){
 if(!Array.isArray(files)||files.length>200)throw Error('一次最多导入 200 个文件')
 const rows=[],errs=[]
 for(const file of [...new Set(files)]){
  try{const s=await fileCheck(file);const isWorkflow=await workflow(s.file),k=kind(s.file)
   const options=isWorkflow?['workflows','assets']:k==='model'?model:['input','output','assets','temp']
   let cat=await guess(s.file,tab);if(!options.includes(cat))cat=options[0]
   rows.push({...s,name:p.basename(s.file),cat,options,already:[...lib.data.values()].some(a=>key(a.file)===key(s.file))})
  }catch(e){errs.push(p.basename(String(file))+': '+e.message)}
 }
 const targets=Object.fromEntries(cats.map(c=>[c,destinations(lib,c)]))
 return {rows,errs,targets,labels:label}
}
async function digest(file,signal){let h=crypto.createHash('sha256');for await(const b of fs.createReadStream(file,{highWaterMark:4*1024*1024,signal}))h.update(b);return h.digest('hex')}
async function identical(a,b,signal,cache=new Map()){const x=await f.stat(a),y=await f.stat(b);if(x.size!==y.size)return false;if(key(a)===key(b))return true;async function hash(file,st){let k=key(file)+'/'+st.size+'/'+st.mtimeMs;if(!cache.has(k)){let h=await digest(file,signal),now=await f.stat(file);if(now.size!==st.size||now.mtimeMs!==st.mtimeMs)throw Error('文件在查重期间变化');cache.set(k,h)}return cache.get(k)}return await hash(a,x)===await hash(b,y)}
async function copyUnique(file,dir,name=p.basename(file),options={}){
 const {signal,progress=()=>{}}=options
 let target=p.join(dir,name)
 if(!inside(target,dir)||p.basename(name)!==name)throw Error('目标名称无效')
 for(let i=1;fs.existsSync(target);i++){
  if(await identical(file,target,signal))return {status:'existing',target}
  target=p.join(dir,p.parse(name).name+' ('+(i+1)+')'+p.extname(name))
 }
 // Copy to a temporary, non-indexed file; publish only when fully written.
 const temp=p.join(dir,'.roxy-'+crypto.randomUUID()+'.part');let done=0,last=0
 const st=await f.stat(file);signal?.throwIfAborted()
 try{await pipeline(fs.createReadStream(file),new Transform({transform(b,e,cb){done+=b.length;if(Date.now()-last>180){last=Date.now();progress(done,st.size)}cb(null,b)}}),fs.createWriteStream(temp,{flags:'wx'}),{signal});signal?.throwIfAborted()
 const end=await f.stat(file);if(end.size!==st.size||end.mtimeMs!==st.mtimeMs||done!==st.size)throw Error('源文件在复制期间变化')
 await f.link(temp,target);progress(done,st.size);return {status:'copied',target}
 }finally{await f.unlink(temp).catch(()=>{})}
}
async function executeImport(lib,rows,options={}){
 const {signal,notify=()=>{}}=options,cache=new Map(),seen=[]
 if(!Array.isArray(rows)||rows.length>200)throw Error('一次最多导入 200 个文件')
 const report=[]
 for(const r of rows){
  if(signal?.aborted)break
  const update=(stage,bytes=0,total=0)=>notify({index:report.length,totalFiles:rows.length,name:p.basename(r.file||''),stage,bytes,total})
  try{
   update('正在识别 / 查重')
   const s=await fileCheck(r.file),cat=r.cat,k=kind(s.file),isWorkflow=await workflow(s.file)
   if(!cats.includes(cat)||model.includes(cat)&&k!=='model'||cat==='workflows'&&!isWorkflow||k==='model'&&!model.includes(cat))throw Error('文件与所选分类不匹配')
   const dest=destinations(lib,cat).find(x=>key(x.path)===key(r.dest))
   if(!dest)throw Error('必须选择已经索引的目录')
   const physical=await f.realpath(dest.path);if(key(physical)!==key(dest.path))throw Error('目标为重定向目录，请添加真实路径')
   const existing=[...lib.data.values()].find(a=>key(a.file)===key(s.file))
   if(existing){report.push({name:p.basename(s.file),status:'existing',target:existing.file});continue}
   // Avoid a second copy when the same model is already present in the chosen folder.
   if(k==='model'||isWorkflow){
    let same
    for(const a of [...lib.data.values(),...seen])if((k==='model'?a.type==='model':a.cat==='workflows')&&a.size===s.size&&await identical(s.file,a.file,signal,cache)){same=a;break}
    if(same){report.push({name:p.basename(s.file),status:'existing',target:same.file});continue}
   }
   update('正在复制',0,s.size)
   const copied=await copyUnique(s.file,physical,p.basename(s.file),{signal,progress:(n,total)=>update('正在复制',n,total)});report.push({name:p.basename(s.file),...copied});seen.push({file:copied.target,size:s.size,type:k,cat})
  }catch(e){if(signal?.aborted)break;report.push({name:p.basename(String(r.file||'')),status:'error',message:e.message})}
 }
 return report
}
async function detailImport(lib,a,files){
 if(!Array.isArray(files)||files.length>200)throw Error('一次最多导入 200 个文件')
 const pics=[],notes=[]
 for(const file of files){const s=await fileCheck(file);if(kind(s.file)==='image')pics.push(s.file);else if(/\.(txt|md)$/i.test(s.file)&&s.size<=1024*1024)notes.push(s.file);else throw Error('详情页只接收效果图或 TXT/MD 文字说明')}
 if(pics.length)await lib.addPics(a,pics)
 if(notes.length){const dest=lib.dirs(a)[1];await f.mkdir(dest,{recursive:true});for(const file of notes)await copyUnique(file,dest,'补充-'+p.basename(file))}
 await lib.attach(a)
}
module.exports={previewImport,executeImport,detailImport,destinations,guess,workflow,identical}

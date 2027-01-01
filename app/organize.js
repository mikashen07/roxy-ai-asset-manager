// SPDX-License-Identifier: GPL-3.0-only
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto')
const f=fs.promises
const scopes=['loras','checkpoints','diffusion_models','base_models','vae','controlnet','more','text_encoders','clip_vision','upscale_models','embeddings','other','input','output','workflows','temp','assets']
const scopePass=(scope,cat)=>!scope||scope===cat||scope==='base_models'&&['checkpoints','diffusion_models'].includes(cat)||scope==='more'&&['text_encoders','clip_vision','upscale_models','embeddings','other'].includes(cat)
const defaults=[
 ['style','画风','styles|画风|风格|风格lora|画风lora|art style'],['character','人物','characters|角色|人物|人物lora|角色lora'],
 ['clothing','服装','outfit|outfits|服饰|服装'],['poses','姿势','pose|姿态|姿势'],['action','动作','actions|动作'],
 ['background','背景','backgrounds|场景|背景'],['concept','概念','concepts|概念'],['objects','物品','object|物品|道具'],
 ['vehicle','载具','vehicles|车|载具'],['buildings','建筑','building|建筑'],['animal','动物','animals|动物'],
 ['tool','工具','tools|工具'],['assets','素材','asset|素材'],['effect','特效','effects|特效']
].map(([id,name,alias])=>({id,name,alias:[id,...alias.split('|')]}))
class Organizer{
 constructor(lib){
  this.lib=lib;this.groups=lib.get('shelves_v1',defaults)
  if(!lib.get('workflow_shelves_v1',false)){
   const extra=[['wf-t2i','工作流·文生图'],['wf-i2i','工作流·图生图'],['wf-video','工作流·视频生成'],['wf-swap','工作流·人物替换'],['wf-motion','工作流·动作迁移'],['wf-upscale','工作流·超分'],['wf-other','工作流·其他']].map(([id,name])=>({id,name,alias:[id]}))
   this.groups=[...this.groups,...extra.filter(x=>!this.groups.some(g=>g.id===x.id||g.name===x.name))]
   lib.set('shelves_v1',this.groups);lib.set('workflow_shelves_v1',true)
  }
 }
 valid(ids){return [...new Set(ids)].filter(id=>this.groups.some(g=>g.id===id))}
 assign(a){
  const current=this.lib.get('placement:'+a.id,null)
  a.explicit=Array.isArray(current)
  if(a.explicit){a.groups=this.valid(current);return}
  a.groups=[]
  if(a.cat==='workflows'){
   const n=a.name.toLowerCase(),g=[]
   if(/文生图|text.to.image|txt2img/.test(n))g.push('wf-t2i')
   if(/图生图|image.to.image|img2img|inpaint|重绘/.test(n))g.push('wf-i2i')
   if(/图生视频|文生视频|视频生成|t2v|i2v/.test(n))g.push('wf-video')
   if(/人物替换|换装|character.swap/.test(n))g.push('wf-swap')
   if(/动作迁移|motion.transfer/.test(n))g.push('wf-motion')
   if(/超分|upscale|ultrasharp|animesharp/.test(n))g.push('wf-upscale')
   a.groups=this.valid(g.length?g:(a.workflow?.groups?.length?a.workflow.groups:['wf-other']));return
  }
  if(a.cat!=='loras')return
  let parts=(p.dirname(a.file).split(p.sep).slice(-3)).concat((a.meta.tags||'').split(/[,，、;；\n]/))
  const set=new Set(parts.map(t=>t.trim().toLowerCase()).filter(Boolean))
  a.groups=this.groups.filter(g=>(g.alias||[]).some(x=>set.has(x))).map(g=>g.id)
 }
 edit({mode,name,id,scope}){
  if(!['new','rename','remove'].includes(mode))throw Error('无效操作')
  const clean=String(name||'').trim().slice(0,32)
  if(mode!=='remove'){
   if(!clean||['未分类','全部','全部分类'].includes(clean))throw Error('请换一个分类名称')
   if(this.groups.some(g=>g.id!==id&&g.name.toLowerCase()===clean.toLowerCase()))throw Error('分类已存在')
  }
  let next=structuredClone(this.groups)
  if(mode==='new')next.unshift({id:crypto.randomUUID(),name:clean,...(scopes.includes(scope)?{scope}: {})})
  else{
   const g=next.find(t=>t.id===id)
   if(!g)throw Error('分类已不存在')
   if(mode==='rename')g.name=clean
   else next=next.filter(t=>t.id!==id)
  }
  this.lib.set('shelves_v1',next);this.groups=next
  if(mode==='remove')for(let a of this.lib.data.values())a.groups=a.groups.filter(g=>g!==id)
  return next
 }
 place({ids,groups,mode}){
  if(!['append','remove','replace','auto'].includes(mode))throw Error('请指定整理方式')
  groups=this.valid(groups)
  if(!groups.length&&['append','remove'].includes(mode))throw Error('请选择分类')
  const entries=[...new Set(ids)].map(id=>this.lib.data.get(id)).filter(Boolean)
  if(!entries.length)throw Error('请先选择要整理的项目')
  const changes=entries.flatMap(a=>{const eligible=groups.filter(id=>scopePass(this.groups.find(g=>g.id===id)?.scope,a.cat));if(groups.length&&!eligible.length&&mode!=='auto')return [];return [[a,mode==='auto'?null:mode==='append'?this.valid([...a.groups,...eligible]):mode==='remove'?a.groups.filter(g=>!eligible.includes(g)):eligible]]})
  this.lib.db.exec('BEGIN IMMEDIATE')
  try{
   for(let [a,v] of changes)this.lib.set('placement:'+a.id,v)
   this.lib.db.exec('COMMIT')
  }catch(e){this.lib.db.exec('ROLLBACK');throw e}
  for(let [a] of changes)this.assign(a)
  return entries.map(({id,groups,explicit})=>({id,groups,explicit}))
 }
}
const key=x=>process.platform==='win32'?x.toLowerCase():x
async function discover(app,lib,parent){
 let roots=new Set(),visited=new Set(),matches=[],partial=false
 if(parent)roots.add(parent)
 else{
  for(let code of ['desktop','documents','downloads','home']){try{roots.add(app.getPath(code))}catch{}}
  roots.add(p.dirname(process.execPath));roots.add(p.dirname(p.dirname(process.execPath)))
  for(let r of lib.extra)if(r.cat==='comfy')roots.add(r.path)
  try{
   const config=p.join(app.getPath('appData'),'ComfyUI','config.json')
   if((await f.stat(config)).size<1024*1024){
    let base=JSON.parse(await f.readFile(config,'utf8')).basePath
    if(typeof base==='string'&&/^[A-Z]:[\\/]/i.test(base))roots.add(base)
   }
  }catch{}
  if(process.platform==='win32')for(let drive of ['C','D','E','F','G'])roots.add(drive+':\\')
 }
 async function walk(dir,depth){
  if(visited.size>=480){partial=true;return}
  let path
  try{path=await f.realpath(dir)}catch{return}
  if(visited.has(key(path)))return
  visited.add(key(path))
  let entries
  try{entries=await f.readdir(path,{withFileTypes:true})}catch{return}
  const folders=entries.filter(d=>d.isDirectory()&&!d.isSymbolicLink()).map(d=>d.name)
  const set=new Set(folders.map(k=>k.toLowerCase()))
  const found=['models','input','output','temp'].filter(x=>set.has(x))
  if((set.has('models')&&(found.length>=2||/comfy/i.test(p.basename(path))||entries.some(x=>x.name==='folder_paths.py')))||(set.has('input')&&set.has('output')&&/comfy/i.test(p.basename(path)))){
   matches.push({path,found,added:lib.extra.some(r=>key(r.path)===key(path))})
   return
  }
  if(!depth)return
  const eligible=folders.filter(x=>!x.startsWith('.')&&!/^(windows|program files.*|appdata|node_modules|roxydata|python.*|\.venv|venv|\$recycle.bin|system volume information|models|output|input|temp|custom_nodes)$/i.test(x))
  const known=x=>/comfy|绘世|秋叶|整合包|^AI$|^ai[_ -]|^stable.?diffusion|^tools$|^software$|^软件$|^工具$|^绘画$|^生成式/i.test(x)
  for(let n of eligible.filter(x=>parent||known(x)).sort((a,b)=>Number(known(b))-Number(known(a)))){
   if(visited.size>=480){partial=true;break}
   await walk(p.join(path,n),depth-1)
  }
 }
 for(let root of roots)await walk(root,3)
 return {matches,partial}
}
module.exports={Organizer,discover}

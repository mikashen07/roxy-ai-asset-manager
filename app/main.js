// SPDX-License-Identifier: GPL-3.0-only
const formats=require('./formats'),decoder=require('./decode')
const {net,app,BrowserWindow,ipcMain,protocol,dialog,shell,nativeImage,clipboard,session}=require('electron')
const p=require('node:path'),fs=require('node:fs'),f=fs.promises,{Readable}=require('node:stream')
const {Catalog,hash,pngInfo,duplicates}=require('./catalog')
const {discover}=require('./organize')
const {requestUsing}=require('./http')
const {Sync}=require('./civitai')
const {previewImport,executeImport,detailImport}=require('./importer')
const vision=require('./search-process')
let online=null,importing=null
function compress(buf){
 let img=nativeImage.createFromBuffer(buf)
 if(img.isEmpty())throw Error('解码失败')
 const {width,height}=img.getSize()
 if(width*height>36000000)throw Error('像素过多')
 if(Math.max(width,height)>1400)img=img.resize(width>height?{width:1400}:{height:1400})
 return img.toJPEG(90)
}
let detections=[]
let win,lib,rev=0,checking=false,stop=false
const folder=app.isPackaged?p.dirname(process.execPath):__dirname
protocol.registerSchemesAsPrivileged([{scheme:'roxy',privileges:{standard:true,secure:true,stream:true,supportFetchAPI:true}}])
function record(id){let a=lib.data.get(id);if(!a)throw Error('没有找到文件，请刷新索引');return a}
let actions20
let studio
function snapshot(){rev++;return {...lib.list(),rev,studio:studio.settings,live:studio.status()}}
async function refresh(){await lib.scan(n=>win.webContents.send('progress',n));studio.reset();return snapshot()}
async function call(op,q={}){
 if(op.endsWith('20'))return actions20(op,q)
 if(op==='cancelScan'){lib.cancelScan=true;return}
 if(op==='studio'){if(q.mode==='config'&&q.ai===false)vision.cancelBackground();return studio.save(q)}
 if(op==='deviceStatus'){
  const devices=require('./devices')
  if(q.mode!=null)devices.save(lib,q.mode)
  return devices.inspect(devices.modeOf(lib))
 }
 if(op==='stopHover21'){decoder.stopHover();return true}
 if(op==='hover21'){const a=record(q.id);if(a.type!=='video')throw Error('非视频');decoder.stopHover();const {key,reused}=await decoder.make(lib.dir,a.file,'hover',0,false);return {key,reused}}
 if(op==='stopMedia'){decoder.cancel();return true}
 if(op==='stopVision')return vision.cancel()
 if(op==='vision')return vision.search(lib,win,q)
 if(op==='haltImport'){importing?.abort();return}
 if(importing&&!['state','copy','show'].includes(op))throw Error('请等待导入完成或取消')
 if(op==='haltCloud'){online?.stop();return}
 if(online&&!['copy','state','show','folder','fav'].includes(op))throw Error('请等待同步结束，或先停止任务')
 if(op==='stop'){stop=true;return}
 if(checking&&!['show','copy','state'].includes(op))throw Error('正在检查重复模型，请稍候')
 if(op==='importPick'){
  const d=await dialog.showOpenDialog(win,{title:'选择要导入的文件',filters:[{name:'全部文件',extensions:['*']},...['image','video','audio'].map((k,i)=>({name:['图片','视频','音频'][i],extensions:formats.list(k)}))],properties:['openFile','multiSelections']})
  return d.canceled?[]:d.filePaths
 }
 if(op==='importPreview')return previewImport(lib,q.files,q.tab)
 if(op==='importFiles'){
  importing=new AbortController()
  try{const report=await executeImport(lib,q.rows,{signal:importing.signal,notify:data=>{if(!win.isDestroyed())win.webContents.send('importprogress',data)}})
   return {report,canceled:importing.signal.aborted,state:await refresh()}
  }finally{importing=null}
 }
 if(op==='detailDrop'){
  const a=record(q.id)
  await detailImport(lib,a,q.files)
  return {...a,derived:formats.derived(a.file),ai:a.images.map(file=>formats.ai.includes(formats.ext(file))),dirs:lib.dirs(a)}
 }
 if(op==='scan')return refresh()
 if(op==='check'){
  if(lib.busy)throw Error('请先等待索引完成')
  checking=true;stop=false
  try{return await duplicates(lib,x=>win.webContents.send('check',x),()=>stop)}
  finally{checking=false}
 }
 if(op==='state')return snapshot()
 if(lib.busy&&!['detail','copy','show'].includes(op))throw Error('请等待索引完成')
 if(op==='syncPrefs'){
  if(![0,1,3,5].includes(q.count))throw Error('无效的效果图数量')
  lib.set('syncPrefs',{...lib.get('syncPrefs',{}),auto:q.auto===true,pg13:q.pg13===true,count:q.count,source:['auto','red','work','official'].includes(q.source)?q.source:'auto'});return
 }
 if(op==='syncCloud'){
  online=new Sync(lib,(url,options)=>requestUsing(net,url,options),data=>{if(!win.isDestroyed())win.webContents.send('syncprogress',data)},850,compress)
  try{
   const result=await online.run(q)
   return {result,state:snapshot()}
  }finally{online=null}
 }
 if(op==='group')return lib.org.edit(q)
 if(op==='place')return lib.org.place(q)
 if(op==='detect'){
  let base
  if(q.choose){
   let d=await dialog.showOpenDialog(win,{title:'选择整合包或安装位置的上级文件夹',properties:['openDirectory']})
   if(d.canceled)return null
   base=d.filePaths[0]
  }
  const result=await discover(app,lib,base)
  detections=result.matches
  return result
 }
 if(op==='connect'){
  const r=detections[q.index]
  if(!r)throw Error('请重新检测')
  if(!r.added)await lib.add(r.path,'comfy')
  if(q.temp&&r.found.includes('temp')){
   const path=p.join(r.path,'temp')
   if(!lib.extra.some(x=>x.path.toLowerCase()===path.toLowerCase()))await lib.add(path,'temp')
  }
  return refresh()
 }
 if(op==='folder'){
  let path=[...lib.roots,...lib.extra].map(r=>r.path).concat([lib.dir,lib.notes,lib.pics]).find(v=>v===q.path)
  if(!path)throw Error('未找到目录')
  let err=await shell.openPath(path);if(err)throw Error(err);return
 }
 if(op==='copy'){clipboard.writeText(String(q.text));return}
 if(op==='yaml'){
  let out=await dialog.showSaveDialog(win,{title:'导出独立的 ComfyUI 路径配置',defaultPath:p.join(lib.dir,'roxy_paths.yaml'),filters:[{name:'YAML',extensions:['yaml']}]})
  if(!out.canceled){if(!/\.ya?ml$/i.test(out.filePath))throw Error('请使用 yaml 扩展名')
   await f.writeFile(out.filePath,lib.yaml(),{flag:'wx'});shell.showItemInFolder(out.filePath);return true}return false
 }
 if(op==='history201')return lib.get('removed201',[])
if(op==='source201'){
 if(lib.busy)throw Error('请等待索引完成')
 const past=lib.get('removed201',[]),list=q.op==='restore'?past:lib.extra
 const r=list.find(x=>x.cat===q.cat&&x.path===q.path)
 if(!r)throw Error('目录已变化')
 const remember=()=>lib.set('removed201',[r,...past.filter(x=>x.path!==r.path||x.cat!==r.cat)])
 if(q.op==='manual')r.manual=!r.manual
 else if(q.op==='remove'){remember();lib.extra=lib.extra.filter(x=>x!==r);if(r.preview)lib.set('temp20',false)}
 else if(q.op==='restore'){
 await lib.add(r.path,r.cat);Object.assign(lib.extra.at(-1),r)
 if(r.preview)lib.set('temp20',r.path)
 lib.set('removed201',past.filter(x=>x!==r))
 }else if(q.op==='cat'||q.op==='path'){
 let path=r.path
 if(q.op==='path'){let d=await dialog.showOpenDialog(win,{properties:['openDirectory']});if(d.canceled)return;path=d.filePaths[0]}
 const before=lib.extra;lib.extra=before.filter(x=>x!==r)
 try{await lib.add(path,q.op==='cat'?q.next:r.cat);lib.extra.at(-1).manual=r.manual;remember()}catch(e){lib.extra=before;throw e}
 }else throw Error('未知操作')
 lib.set('sources',lib.extra);return refresh()
}

 if(op==='add'){
  const d=await dialog.showOpenDialog(win,{title:'选择已有的文件夹',properties:['openDirectory']})
  if(d.canceled)return
  await lib.add(d.filePaths[0],q.cat);return refresh()
 }
 if(op==='remove'){const r=lib.extra.find(x=>x.cat===q.cat&&x.path===q.path);if(!r)throw Error('来源已变化');if(r.preview)lib.set('temp20',false);lib.extra=lib.extra.filter(x=>x!==r);lib.set('sources',lib.extra);return refresh()}
 if(op==='batch217'){
 if(!Array.isArray(q.ids)||!['','PG','PG-13','R','X','XXX'].includes(q.grade))throw Error('请选择本地评级')
 const updates=[],ids=new Set(q.ids)
 for(const id of ids){
 const a=lib.data.get(id),file=a?.type==='image'?a.file:a?.type==='model'?a.images[0]:null
 if(!file||lib.hidden.has(id))continue
 try{const {levels216}=await lib.local216(a,{files:[file],grade:q.grade});updates.push({id,levels216})}
 catch(e){if(!/请选择|请重新选择|请刷新|请重试|已移动/.test(e.message))throw e}
 }
 return {updates,skipped:ids.size-updates.length}
 }
 let a=record(q.id)
 if(op==='convertMedia'&&['video','audio'].includes(a.type)){
 const {path,...info}=await decoder.make(lib.dir,a.file,a.type,q.start)
 return info
 }
 if(op==='openMedia'&&formats.get(a.file)&&['image','audio','video'].includes(a.type)){
 if(!await f.stat(a.file).then(s=>s.isFile(),()=>false))throw Error('原件已移动，请刷新索引')
 const err=await shell.openPath(a.file);if(err)throw Error(err);return
 }
 if(op==='rate216'){if(!Array.isArray(q.files))throw Error('请选择效果图');return lib.local216(a,q)}
 if(op==='detail')return {...a,origin:lib.get('origin20:'+a.id,null),derived:formats.derived(a.file),ai:a.images.map(file=>formats.ai.includes(formats.ext(file))),dirs:lib.dirs(a)}
 if(op==='clean'&&a.ext==='png'){
 const out=await dialog.showSaveDialog(win,{title:'另存 PNG · 去除文字、工作流和 EXIF，保留色彩配置及像素，不处理画面水印',defaultPath:p.join(app.getPath('downloads'),'shared.png'),filters:[{name:'PNG',extensions:['png']}]})
 if(out.canceled||!out.filePath)return false
 if(p.extname(out.filePath).toLowerCase()!=='.png')throw Error('请使用 .png 扩展名')
 await require('./clean')(a.file,out.filePath)
 shell.showItemInFolder(out.filePath);return true
 }
 if(op==='history')return historyFor(a)
 if(op==='cancelHistory'){historyTask++;return}
 if(op==='png')return a.ext==='png'?associate(await pngInfo(a.file),modelIndex()):{}
 if(op==='exportWorkflow'){
  if(a.ext!=='png')throw Error('当前仅支持从 PNG 导出内嵌工作流')
  const raw=(await pngInfo(a.file)).raw?.workflow
  if(!raw)throw Error('此图片未包含可导出的工作流')
  let graph;try{graph=JSON.parse(raw)}catch{throw Error('内嵌工作流不是有效 JSON，保留原始记录供检查')}
  if(!graph||!Array.isArray(graph.nodes))throw Error('内嵌记录不是可确认的 ComfyUI 画布工作流')
  const out=await dialog.showSaveDialog(win,{title:'导出 ComfyUI 工作流',defaultPath:p.join(app.getPath('downloads'),p.parse(a.file).name+'-workflow.json'),filters:[{name:'ComfyUI 工作流 JSON',extensions:['json']}]})
  if(out.canceled||!out.filePath)return false
  if(!/\.json$/i.test(out.filePath))throw Error('请选择 .json 文件扩展名')
  try{await f.writeFile(out.filePath,raw,{encoding:'utf8',flag:'wx'})}catch(e){if(e.code==='EEXIST')throw Error('文件已存在，请选择其他文件名，避免覆盖');throw e}
  shell.showItemInFolder(out.filePath);return true
 }
 if(op==='show'){shell.showItemInFolder(a.file);return}
 if(op==='subdir'){
  let path=lib.dirs(a)[q.notes?1:0];await f.mkdir(path,{recursive:true});let err=await shell.openPath(path);if(err)throw Error(err);return
 }
 if(op==='fav'){a.fav=!a.fav;lib.set('fav'+a.id,a.fav);return a.fav}
 if(op==='pics'){
  let d=await dialog.showOpenDialog(win,{title:'添加效果图到图书馆',properties:['openFile','multiSelections'],filters:[{name:'效果图',extensions:formats.list('image')} ]})
  if(d.canceled)return
  await lib.addPics(a,d.filePaths);return {...a,derived:formats.derived(a.file),ai:a.images.map(file=>formats.ai.includes(formats.ext(file))),dirs:lib.dirs(a)}
 }
 if(op==='save'){await lib.save(a,q.meta);return {...a,derived:formats.derived(a.file),ai:a.images.map(file=>formats.ai.includes(formats.ext(file))),dirs:lib.dirs(a)}}
}
let active=0,queue=[]
const inflight=new Map()
function thumb(file){
 if(inflight.has(file))return inflight.get(file)
 const task=makeThumb(file).finally(()=>inflight.delete(file))
 inflight.set(file,task)
 return task
}
async function makeThumb(file){
 if(active>=3)await new Promise(r=>queue.push(r))
 active++
 try{
  let st=await f.stat(file),cache=p.join(lib.cache,hash(file+st.mtimeMs+':'+st.size+':'+st.ctimeMs)+'.jpg')
  if(!await f.access(cache).then(()=>true,()=>false)){
   let img=await nativeImage.createThumbnailFromPath(file,{width:520,height:520}).catch(()=>null)
   if((!img||img.isEmpty())&&/\.(?:jpg|jpeg|png)$/i.test(file)&&st.size<24*1024*1024){
    const input=nativeImage.createFromPath(file)
    if(input&&!input.isEmpty()){
     let {width,height}=input.getSize()
     img=Math.max(width,height)>520?input.resize(width>height?{width:520}:{height:520}):input
    }
   }

   if(!img||img.isEmpty())throw Error('无缩略图')
   await f.writeFile(cache,img.toJPEG(86))
  }
  return cache
 }finally{active--;queue.shift()?.()}
}
async function media(request){
 try{
 const u=new URL(request.url),[id,slot]=u.pathname.slice(1).split('/'),a=record(id)
 let path=slot==='original'&&['image','video','audio'].includes(a.type)?a.file:a.images[Number(slot)]
 if(u.host==='derived')path=decoder.lookup(slot,a.file)
 if(typeof path!=='string')return new Response(null,{status:404})
 if(u.host==='thumb'){
 if(formats.get(path)?.kind==='audio')path=(await decoder.make(lib.dir,path,'wave',0,false)).path
 else if(formats.derived(path)||formats.get(path)?.kind==='video')path=(await decoder.make(lib.dir,path,'poster',0,false)).path
 else try{path=await thumb(path)}catch{path=(await decoder.make(lib.dir,path,'poster',0,false)).path}
 }else if(u.host==='view'&&formats.derived(path))path=(await decoder.make(lib.dir,path,'image')).path
 else if(!['view','derived'].includes(u.host))throw Error()
 let type=formats.get(path)?.mime
 if(!type)throw Error()
 let size=(await f.stat(path)).size,start=0,end=size-1,status=200
 let headers={'Content-Type':type,'Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}
 let range=/^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range')||'')
 if(request.headers.has('range')&&(!range||(!range[1]&&!range[2])||!size))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}})
 if(range){
  if(!range[1])start=Math.max(0,size-Number(range[2]))
  else{start=Number(range[1]);if(range[2])end=Math.min(end,Number(range[2]))}
  if(start>end)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}})
  headers['Content-Range']='bytes '+start+'-'+end+'/'+size;status=206
 }
 headers['Content-Length']=String(end-start+1)
 if(u.host==='thumb'&&!range&&request.method==='GET'&&size>0&&size<=131072){
 const bytes=await f.readFile(path)
 if(bytes.length===size)return new Response(bytes,{status,headers})
 }
 return new Response(size&&request.method!=='HEAD'?Readable.toWeb(fs.createReadStream(path,{start,end})):null,{status,headers})
 }catch{return new Response(null,{status:404})}
}
if(!app.requestSingleInstanceLock())app.quit()
else{
 app.on('second-instance',()=>{if(win){win.restore();win.focus()}})
 app.whenReady().then(async()=>{
  lib=new Catalog(p.join(folder,'RoxyData'))
  protocol.handle('roxy',media)
  session.defaultSession.setPermissionRequestHandler((wc,per,cb)=>cb(false))
  win=new BrowserWindow({width:1420,height:915,minWidth:1000,minHeight:680,backgroundColor:'#f7f8fc',icon:p.join(__dirname,'roxy.ico'),autoHideMenuBar:true,title:'Roxy图书馆',webPreferences:{preload:p.join(__dirname,'preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
  win.removeMenu()
  await require('./library20').discover(lib)
  const prefs=lib.get('syncPrefs',{})
  if(!['auto','official','red','work'].includes(prefs.source)){
   lib.set('syncPrefs',{count:1,...prefs,previousSource:prefs.source||null,source:'auto',auto:false})
  }
  actions20=require('./library20').install(lib,win,refresh)
  studio=require('./studio').workbench(lib,(kind,value)=>{if(!win.isDestroyed())win.webContents.send('updates19',{kind,value})})
  studio.reset()
  let aiBusy=false
  const autoIndex=setInterval(async()=>{
   if(aiBusy||!studio.settings.ai||!studio.aiQueue.size||lib.busy||online||importing||checking)return
   const ids=[...studio.aiQueue].slice(0,8)
   aiBusy=true
   try{const r=await vision.search(lib,win,{mode:'index',subset:ids,background:true});if(!r.cancelled)ids.forEach(id=>studio.aiQueue.delete(id))}
   catch(e){if(!/等当前|正在处理/.test(e.message))ids.forEach(id=>studio.aiQueue.delete(id))}
   finally{aiBusy=false}
  },16000)
  win.on('closed',()=>{clearInterval(autoIndex);studio.close()})
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',e=>e.preventDefault())
  const dragIcon=nativeImage.createFromPath(p.join(__dirname,'web','roxy.png')).resize({width:56,height:56})
  ipcMain.on('roxy:drag', (ev,id,slot)=>{
   if(ev.senderFrame!==win.webContents.mainFrame||ev.sender!==win.webContents)return
   try{
    const a=record(id)
    const file=slot==='original'&&formats.get(a.file)?a.file:Number.isInteger(slot)&&slot>=0?a.images[slot]:null
    if(typeof file!=='string'||!p.isAbsolute(file)||!fs.statSync(file).isFile())throw Error('原图已移动或不存在，请刷新索引')
    const st=fs.statSync(file)
    const cache=p.join(lib.cache,hash(file+st.mtimeMs+':'+st.size+':'+st.ctimeMs)+'.jpg')
    const image=fs.existsSync(cache)?nativeImage.createFromPath(cache):dragIcon
    ev.sender.startDrag({file,icon:image.isEmpty()?dragIcon:image.resize({width:72})})
   }catch(e){ev.sender.send('dragerror',e.message)}
  })
  ipcMain.handle('roxy',async(ev,...args)=>{
   if(ev.senderFrame!==win.webContents.mainFrame)return {error:'无效的页面'}
   try{return {value:await call(...args)}}catch(e){return {error:e.message}}
  })
  return win.loadFile(p.join(__dirname,'web/index.html'))
 }).catch(e=>{dialog.showErrorBox('Roxy图书馆','请完整解压到有写入权限的文件夹。\n'+e.message);app.quit()})
 app.on('window-all-closed',()=>{decoder.cancel(true);vision.cancel();online?.stop();importing?.abort();app.quit()})
}

const norm=s=>p.normalize(s).toLowerCase()
function modelIndex(){
 const index=new Map()
 for(const a of lib.data.values())if(a.type==='model'){
 const type=a.cat==='loras'?'LoRA':['checkpoints','diffusion_models'].includes(a.cat)?'底模':null
 if(!type)continue
 for(const path of [a.file,p.relative(a.source,a.file)]){
 const key=type+norm(path)
 if(!index.has(key))index.set(key,[])
 index.get(key).push(a)
 }
 }
 return index
}
function associate(data,index){
 const ambiguous=data.warnings.some(w=>w.includes('无法唯一确定'))
 for(const section of data.sections)for(const r of section.rows){
 if(!['底模','LoRA'].includes(r.label))continue
 const key=r.label+norm(r.resource||r.value)
 const hits=index.get(key)||[]
 r.status=hits.length>1?'同路径冲突 · '+hits.length+' 个候选':!hits.length?'未找到对应路径':ambiguous?'候选分支 · 不确认使用':'路径唯一 · 未核验哈希'
 if(hits.length===1&&!ambiguous)r.target=hits[0].id
 }
 return data
}
const historyCache=new Map()
let historyTask=0
async function historyFor(model){
 const token=++historyTask,idx=modelIndex(),items=[]
 let failed=0
 for(const a of lib.data.values()){
 if(token!==historyTask)return null
 if(a.type!=='image'||a.ext!=='png')continue
 try{
 const st=await f.stat(a.file),key=a.id+':'+st.mtimeMs+':'+st.ctimeMs+':'+st.size
 let data=historyCache.get(key)
 if(!data){
 const {sections,warnings}=await pngInfo(a.file)
 data={warnings,sections:sections.map(s=>({rows:s.rows.filter(r=>r.resource).map(({resource,label})=>({resource,label}))}))}
 if(historyCache.size>=3000)historyCache.delete(historyCache.keys().next().value)
 historyCache.set(key,data)
 }
 if(associate(structuredClone(data),idx).sections.some(s=>s.rows.some(r=>r.target===model.id)))items.push({id:a.id,name:a.name})
 }catch{failed++}
 }
 return {items,failed}
}

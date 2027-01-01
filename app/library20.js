// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const fs=require('node:fs'),f=fs.promises,p=require('node:path'),crypto=require('node:crypto')
const {dialog,shell}=require('electron')
const {pngInfo}=require('./catalog')
const {digest}=require('./identity')
const canon=x=>p.resolve(x).toLowerCase()
async function discover(lib){
 const explicit=lib.get('temp20',null)
 const found=[]
 if(explicit===false)return; if(explicit)found.push(explicit)
 else for(const r of lib.extra.filter(x=>x.cat==='models')){
 const root=p.dirname(r.path)
 if(!fs.existsSync(p.join(root,'main.py'))||!fs.existsSync(p.join(root,'folder_paths.py')))continue
 const log=p.join(p.dirname(root),'logs','comfyui.log')
 try{
 const h=await f.open(log,'r'),b=Buffer.alloc(196608)
 try{await h.read(b,0,b.length,0)}finally{await h.close()}
 const text=b.toString(),override=text.match(/Setting temp directory to:\s*([^\r\n]+)/i)
 if(!text.includes('Setting output directory to:')||!text.toLowerCase().includes(root.toLowerCase()))continue
 const temp=override?.[1]?.trim()||p.join(root,'temp')
 if(p.isAbsolute(temp)&&p.basename(temp).toLowerCase()==='temp'&&!temp.startsWith('\\\\'))found.push(temp)
 }catch{}
 }
 for(const dir of found)if(!lib.extra.some(r=>r.cat==='temp'&&canon(r.path)===canon(dir)))lib.extra.push({cat:'temp',path:dir,preview:true})
 else for(const r of lib.extra)if(canon(r.path)===canon(dir)&&r.cat==='temp')r.preview=true
}
async function publish(file,dir,suffix){
 await f.mkdir(dir,{recursive:true})
 const src=await f.stat(file),id=crypto.randomUUID(),dst=p.join(dir,p.parse(file).name.slice(0,86)+'-'+suffix+'-'+id.slice(0,12)+p.extname(file)),tmp=p.join(dir,'.'+id+'.part')
 try{
 await f.copyFile(file,tmp,fs.constants.COPYFILE_EXCL)
 const st=await f.stat(file)
 if(src.mtimeMs!==st.mtimeMs||src.size!==st.size||await digest(file)!==await digest(tmp))throw Error('源文件有变化，请稍后重试')
 await f.link(tmp,dst)
 return dst
 }finally{await f.unlink(tmp).catch(()=>{})}
}
function install(lib,win,refresh){
 let external=null;const edit=require('./render20')(lib,win)
 function dest(){return lib.get('editRoot20',lib.roots.find(r=>r.cat==='edits').path)}
 async function choose(op){
 const t=op==='tempRoot20'
 const d=await dialog.showOpenDialog(win,{title:t?'选择 ComfyUI 实际临时目录':'选择编辑区保存位置（将在目录中建立 Roxy-编辑区）',properties:['openDirectory','createDirectory']})
 if(d.canceled)return null
 const base=await f.realpath(d.filePaths[0]),path=t?base:p.join(base,'Roxy-编辑区')
 if(base===p.parse(base).root||base.startsWith('\\\\')||canon(path).startsWith(canon(lib.dir)+p.sep))throw Error('请选独立本地目录')
 if([...lib.extra,...lib.roots].some(r=>(canon(path)===canon(r.path)&&r.cat!==(t?'temp':'edits'))||canon(path).startsWith(canon(r.path)+p.sep)||canon(r.path).startsWith(canon(path)+p.sep)))throw Error('目录与已有索引重叠，请选独立位置')
 if(t){
 lib.extra=lib.extra.filter(r=>!r.preview)
 lib.set('temp20',path)
 }else{
 await f.mkdir(path,{recursive:true})
 if(canon(await f.realpath(path))!==canon(path))throw Error('请选择非链接目录')
 lib.set('editRoot20',path)
 }
 if(!lib.extra.some(r=>canon(r.path)===canon(path)))lib.extra.push({path,cat:t?'temp':'edits',preview:t})
 else if(t)lib.extra.find(r=>canon(r.path)===canon(path)).preview=true
 lib.set('sources',lib.extra)
 return refresh()
 }
 async function call(op,q){
 if(op==='abort20'){edit.stop();return}
 if(op==='full20'){win.setFullScreen(!!q.on);return}
 if(op==='paths20')return {edits:dest(),temp:lib.extra.filter(r=>r.preview).map(r=>r.path),excluded:lib.hidden.size}
 if(lib.busy)throw Error('请等刷新完成')
 if(op==='tempRoot20'||op==='editRoot20')return choose(op)
 if(op==='restore20'){lib.hidden.clear();lib.set('hidden20',[]);return refresh()}
 if(op==='sticker20')return edit.sticker()
 if(op==='external20'){
 const fm=require('./formats')
 const d=await dialog.showOpenDialog(win,{title:'选择只读编辑源',properties:['openFile'],filters:[{name:'图片和视频',extensions:[...fm.list('image'),...fm.list('video')]}]})
 if(d.canceled)return null
 const file=await f.realpath(d.filePaths[0]),type=fm.get(file)?.kind,st=await f.stat(file)
 if(!st.isFile()||!['image','video'].includes(type))throw Error('请选择图片或视频')
 external={id:crypto.randomUUID(),name:p.parse(file).name,file,ext:fm.ext(file),size:st.size,time:st.mtimeMs,type,external:true}
 await edit.probe(external)
 const {id,name,ext}=external;return {id,name,ext,type,external:true}
}
const a=(op==='render20'||op==='probe20')&&external&&q.id===external.id?external:lib.data.get(q.id)

 if(!a)throw Error('原件已移走，请刷新')
 if(op==='probe20')return edit.probe(a)
 if(op==='render20'){
 const result=await edit.render(a,q,dest())
 if(q.mode!=='save')return result
 const source=lib.get('origin20:'+a.id,null)
 const raw=a.ext==='png'?(await pngInfo(a.file)).raw:null
 const r=[...lib.roots,...lib.extra].find(x=>x.cat==='edits'&&canon(x.path)===canon(p.dirname(result)))
 const item=await lib.liveAsset(result,await f.stat(result),r)
 lib.set('origin20:'+item.id,{parent:a.id,file:a.file,original:source?.original||a.file,raw:source?.raw||raw,date:Date.now()})
 lib.data.set(item.id,item)
 return {id:item.id,file:result,row:lib.list([item]).items[0]}
 }
 if(op==='origin20'){
 const raw=lib.get('origin20:'+a.id,null)?.raw
 if(!raw)throw Error('未记录生成信息')
 const out=await dialog.showSaveDialog(win,{title:'导出来源记录（非编辑结果的生成参数）',defaultPath:'original-metadata.json',filters:[{name:'JSON',extensions:['json']}]})
 if(!out.canceled&&/\.json$/i.test(out.filePath))await f.writeFile(out.filePath,JSON.stringify(raw,null,2),{flag:'wx'})
 return
 }
 if(op==='collect20'){
 if(a.cat!=='temp'||a.type!=='image')throw Error('请选择临时图片')
 const r=lib.roots.find(x=>x.cat==='output')
 const path=await publish(a.file,r.path,'收录')
 const item=await lib.liveAsset(path,await f.stat(path),r)
 lib.data.set(item.id,item)
 return lib.list([item]).items[0]
 }
 if(op==='hide20'){lib.hidden.add(a.id);lib.set('hidden20',[...lib.hidden]);return true}
 if(op==='trash20'||op==='detach20'||op==='picTrash20'){
 const pic=op!=='trash20',file=pic?a.images[q.slot]:a.file
 if(!file||pic&&(file!==q.file||canon(file)===canon(a.file)))throw Error('不能从效果图中删除原件')
 if(op==='detach20'){
 const hidden=new Set(lib.get('skipPics20:'+a.id,[]));hidden.add(canon(file));lib.set('skipPics20:'+a.id,[...hidden])
 }else{
 const st=await f.lstat(file)
 if(!st.isFile()||st.isSymbolicLink()||canon(await f.realpath(file))!==canon(file)||file.startsWith('\\\\'))throw Error('仅支持本地普通文件')
 if(!pic&&(st.size!==a.size||st.mtimeMs!==a.time))throw Error('原件已变化，请刷新后核对')
 const own=canon(file).startsWith(canon(lib.dirs(a)[0])+p.sep)
 const d=await dialog.showMessageBox(win,{type:'warning',buttons:['取消','移入回收站'],defaultId:0,cancelId:0,message:own?'移除馆内效果图副本？':'移入系统回收站？这会影响磁盘上的文件。',detail:file+'\n其他应用也可能正在使用此文件。'})
 if(d.response!==1)return false
 const now=await f.lstat(file)
 if(st.ino!==now.ino||st.ctimeMs!==now.ctimeMs||st.size!==now.size||!now.isFile())throw Error('文件已变化，请重新核对')
 await shell.trashItem(file)
 if(!pic){lib.data.delete(a.id);return true}
 a.near=a.near.filter(x=>canon(x)!==canon(file))
 }
 const note=lib.get('note'+a.id)
 if(a.meta.cover&&canon(a.meta.cover)===canon(file)){delete note.cover;delete note.localCover;lib.set('note'+a.id,note)}
 await lib.attach(a);return true
 }
 throw Error('操作不可用')
 }
 win.on('closed',edit.stop)
 return call
}
module.exports={discover,install}


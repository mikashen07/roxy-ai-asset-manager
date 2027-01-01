// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const {utilityProcess,dialog}=require('electron'),p=require('node:path'),fs=require('node:fs')
const devices=require('./devices'),{schedule}=require('./scheduler')
let current=null
function cancel(){
 if(current){current.cancel();return true}
 return false
}
function cancelBackground(){if(current?.background)current.cancel()}
async function search(lib,win,q){
 if(!q.background&&current?.background){cancelBackground();await new Promise(ok=>setTimeout(ok,120))}
 if(lib.busy||current)throw Error('请等当前任务完成')
 const formats=require('./formats')
 const valid=name=>typeof name==='string'&&formats.ai.includes(formats.ext(name))
 const rows=[]
 for(let a of (q.background?q.subset.map(id=>lib.data.get(id)).filter(Boolean):lib.data.values())){
  if(q.scope==='loras'&&a.cat!=='loras'||q.scope==='output'&&a.cat!=='output'||q.scope==='image'&&a.type!=='image')continue
  a.images.forEach((file,slot)=>{if(valid(file))rows.push({id:a.id,slot,file})})
 }
 if(q.mode!=='test'&&!rows.length)throw Error('这个范围还没有可搜索的图片。请先添加图片目录或给模型配图。')
 let text='',file='',exclude=''
 if(q.mode==='pick'){
  const d=await dialog.showOpenDialog(win,{title:'选择参考图片',filters:[{name:'图片',extensions:formats.ai}],properties:['openFile']})
  if(d.canceled)return {cancelled:true}
  file=d.filePaths[0]
 }else if(q.mode==='image'){
  exclude=q.id;file=lib.data.get(exclude)?.images[q.slot]
  if(!file)throw Error('未找到参考图')
 }else if(q.mode==='drop'){file=q.file;if(!valid(file)||!p.isAbsolute(file))throw Error('请拖入一张本地图片')}
 else if(q.mode==='text'){text=String(q.text||'').trim().slice(0,380);if(!text)throw Error('请先输入一句描述')}
 else if(!['index','test'].includes(q.mode))throw Error('请选择查询方式')
 if(current)throw Error('正在处理其他任务')
 if(!fs.existsSync(p.join(__dirname,'ai','onnx','text_model_int8.onnx')))throw Error('找不到模型，请完整解压带 AI 的版本')
 const mode=q.background?'cpu':devices.modeOf(lib)
 const task=schedule({
  mode,
  report:m=>{if(!q.background&&!win.isDestroyed())win.webContents.send('visionProgress',m)},
  start:plan=>{
   const child=utilityProcess.fork(p.join(__dirname,'vision.js'),[],{serviceName:'Roxy 搜图 · '+(plan.gpu?'DirectML':'CPU')})
   child.once('spawn',()=>{try{child.postMessage({dir:lib.dir,rows:q.mode==='test'?[]:rows,text,file,exclude,plan,test:q.mode==='test'})}catch{child.kill()}})
   return child
  }
 })
 task.background=!!q.background;current=task
 try{return {...await task.result,label:text||p.basename(file||'')}}
 finally{if(current===task)current=null}
}
module.exports={search,cancel,cancelBackground}

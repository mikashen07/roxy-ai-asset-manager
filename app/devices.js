// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const {execFile}=require('node:child_process'),fs=require('node:fs'),p=require('node:path')
const modes=['auto','cpu','gpu']
const modeOf=lib=>{const m=lib.get('vision-device-v1','auto');return modes.includes(m)?m:'auto'}
function save(lib,mode){if(!modes.includes(mode))throw Error('未知设备选项');lib.set('vision-device-v1',mode)}
function choose(list){
 return list.filter(a=>Number.isSafeInteger(a.id)&&a.id>=0&&a.id<32&&typeof a.name==='string'&&a.name.length>0)
  .sort((a,b)=>Number(b.vendor===0x10de)-Number(a.vendor===0x10de)||b.memory-a.memory)[0]
}
async function probe(action='initial'){
 if(process.platform!=='win32')return {state:-1,adapters:[]}
 return new Promise(resolve=>{
  execFile(p.join(__dirname,'device','RoxyDevice.exe'),[action],{windowsHide:true,timeout:3500,maxBuffer:65536},(err,out)=>{
   if(!err)try{
    const x=JSON.parse(out)
    if(Array.isArray(x.adapters)&&[0,1,2,-1].includes(x.state))return resolve(x)
   }catch{}
   resolve({state:-1,adapters:[]})
  })
 })
}
function plan(mode,adapter,state,available=true){
 const cpu=reason=>({gpu:false,reason,device:'CPU'})
 if(mode==='cpu')return cpu('已选择仅 CPU')
 if(!available)return cpu('未找到 GPU 模型，请完整解压更新包')
 if(mode==='auto'&&state===1)return cpu('ComfyUI 正在运行')
 if(mode==='auto'&&state===2)return cpu('检测到 Python main.py，暂按 ComfyUI 处理')
 if(mode==='auto'&&state!==0)return cpu('无法确认 ComfyUI 状态，暂用 CPU')
 if(!adapter)return cpu('未检测到可用显卡')
 return {gpu:true,id:adapter.id,device:adapter.name,reason:mode==='auto'?'未检测到 ComfyUI':'手动优先 GPU，不检测 ComfyUI'}
}
async function inspect(mode,read=probe){
 if(mode==='cpu')return {mode,plan:plan(mode),adapter:null}
 const available=fs.existsSync(p.join(__dirname,'ai','onnx','vision_model_fp16.onnx'))
 const found=available?await read(mode==='auto'?'initial':'graphics'):{adapters:[],state:-1}
 const adapter=choose(found.adapters)
 return {mode,adapter,plan:plan(mode,adapter,found.state,available)}
}
module.exports={inspect,modeOf,choose,probe,plan,save}

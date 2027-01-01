// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const device=require('./devices')
// Each backend owns a short-lived utility process. Wait for exit before re-opening SQLite.
function schedule({mode,start,report,inspect=device.inspect,probe=device.probe,interval=2400}){
 let finished=false,active=null,timer,pending=null,quiet=0,canSwitch=true,adapter,last={},switches=0
 let resolve,reject
 const result=new Promise((ok,bad)=>{resolve=ok;reject=bad})
 function end(value,error){
  if(finished)return
  finished=true;clearTimeout(timer)
  const old=active;active=null
  if(old)try{old.kill()}catch{}
  if(error)reject(Error(error));else resolve(value)
 }
 function notify(plan,phase){
  if(!finished)report({...last,phase:phase||last.phase||'准备索引',plan,switches})
 }
 function follow(child,plan){
  clearTimeout(timer)
  if(mode!=='auto'||!adapter||!canSwitch||pending||finished||child!==active)return
  timer=setTimeout(async()=>{
   let state
   try{state=(await probe('watch')).state}catch{state=-1}
   if(finished||active!==child||pending)return
   const next=device.plan(mode,adapter,state)
   quiet=state===0?quiet+1:0
   // Yield immediately. Require two consecutive idle samples before reloading DirectML.
   if(plan.gpu!==next.gpu&&(!next.gpu||quiet>=2))return change(child,next)
   if(!plan.gpu&&!next.gpu&&next.reason!==plan.reason){plan.reason=next.reason;notify(plan)}
   follow(child,plan)
  },interval)
 }
 function change(child,plan){
  if(finished||child!==active||pending)return
  clearTimeout(timer);pending=plan;quiet=0
  notify(plan,plan.gpu?'ComfyUI 已退出，切换显卡':'释放显存，转到 CPU')
  try{child.kill()}catch{end(null,'无法结束上一个推理进程，请重启图书馆')}
 }
 function fallback(){
  canSwitch=false
  return {gpu:false,device:'CPU',reason:'显卡推理未能完成，本次回退 CPU'}
 }
 function launch(plan){
  if(finished)return
  let child
  try{child=start(plan)}
  catch(e){if(plan.gpu)return launch(fallback());return end(null,e.message)}
  active=child;pending=null
  notify(plan,switches?'从已有索引继续':'准备索引')
  child.on('message',m=>{
   if(finished||child!==active||pending)return
   if(m.progress){last=m.progress;notify(plan);return}
   if(m.error){
    if(plan.gpu)return change(child,fallback())
    return end(null,m.error)
   }
   if(m.result)end({...m.result,plan,switches})
  })
  child.once('error',err=>{
   if(finished||child!==active||pending)return
   if(plan.gpu)return change(child,fallback())
   end(null,err?.message||'推理进程未能启动')
  })
  child.once('exit',()=>{
   if(finished||child!==active)return
   active=null;clearTimeout(timer)
   if(pending||plan.gpu){switches++;launch(pending||fallback())}
   else end(null,'CPU 推理进程意外退出，请检查安装是否完整。')
  })
  follow(child,plan)
 }
 Promise.resolve().then(()=>inspect(mode)).then(x=>{adapter=x.adapter;launch(x.plan)}).catch(e=>end(null,e.message))
 return {result,cancel(){end({cancelled:true})}}
}
module.exports={schedule}

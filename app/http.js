// SPDX-License-Identifier: GPL-3.0-only
'use strict'
function requestUsing(net,url,options){
 return new Promise((resolve,reject)=>{
  const signal=options.signal
  signal.throwIfAborted()
  let req,settled=false
  const finish=(err,value,terminate=false)=>{
   if(settled)return
   settled=true;signal.removeEventListener('abort',abort)
   if(err)reject(err);else resolve(value)
   if(terminate)try{req?.abort()}catch{}
  }
  const abort=()=>finish(Error('Request aborted'),null,true)
  const fail=e=>finish(e instanceof Error?e:Error(String(e)),null,true)
  try{
   req=net.request({url,method:'GET',redirect:'manual',credentials:'omit',useSessionCookies:false})
   req.setHeader('Accept',options.headers.Accept)
   signal.addEventListener('abort',abort,{once:true})
   req.on('error',fail)
   req.on('abort',()=>fail(Error('Request aborted')))
   // Electron may emit request close before response. Wait for response or signal deadline.
   req.on('redirect',(status,method,to)=>finish(null,new Response(null,{status,headers:{location:to}}),true))
   req.on('response',res=>{
    if(settled)return
    const status=res.statusCode
    res.on('error',fail)
    res.on('aborted',()=>fail(Error('Response interrupted')))
    res.on('close',()=>finish(Error('Response closed before completion')))
    if(status!==200){
     finish(null,new Response(null,{status,headers:{'retry-after':String(res.headers['retry-after']||'')}}),true);return
    }
    const length=Number(res.headers['content-length'])
    if(length>16777216){fail(Error('Response too large'));return}
    let parts=[],n=0
    res.on('data',part=>{
     if(settled)return
     n+=part.length
     if(n>16777216){fail(Error('Response too large'));return}
     parts.push(part)
    })
    res.on('end',()=>{
     if(!settled)finish(null,new Response(Buffer.concat(parts),{status,headers:{'content-type':String(res.headers['content-type']||''),'content-length':String(length||'')}}))
    })
   })
   if(signal.aborted){abort();return}
   req.end()
  }catch(e){fail(e)}
 })
}
module.exports={requestUsing}

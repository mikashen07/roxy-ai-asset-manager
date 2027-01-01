// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const fs=require('node:fs/promises')
async function clean(file,target){
 const src=await fs.open(file,'r')
 let dst
 try{
 const size=(await src.stat()).size
 const read=async(pos,n)=>{
 const b=Buffer.alloc(n)
 if((await src.read(b,0,n,pos)).bytesRead!==n)throw Error('PNG 数据不完整')
 return b
 }
 const sig=await read(0,8)
 if(sig.toString('hex')!=='89504e470d0a1a0a')throw Error('不是 PNG')
 const spans=[]
 let image=false,end=false
 for(let pos=8,i=0;i<50000&&pos<size;i++){
 const h=await read(pos,8),len=h.readUInt32BE()+12,type=h.toString('latin1',4)
 if(pos+len>size||(!i&&type!=='IHDR'))throw Error('PNG 结构异常')
 if(type==='IDAT')image=true
 if(['IHDR','PLTE','IDAT','IEND','tRNS','gAMA','cHRM','sRGB','iCCP','sBIT','acTL','fcTL','fdAT','cICP','mDCV','cLLI'].includes(type))spans.push([pos,len])
 else if(/^[A-Z]/.test(type))throw Error('未知 PNG 关键块')
 if(type==='IEND'){end=true;break}
 pos+=len
 }
 if(!image||!end)throw Error('PNG 不完整')
 dst=await fs.open(target,'wx')
 for(let [pos,len] of [[0,8],...spans])while(len){
 const n=Math.min(len,524288)
 await dst.writeFile(await read(pos,n))
 pos+=n;len-=n
 }
 }finally{await src.close();await dst?.close()}
}
module.exports=clean

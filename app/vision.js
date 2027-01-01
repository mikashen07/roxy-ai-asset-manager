// SPDX-License-Identifier: GPL-3.0-only
'use strict'
// This module runs in a short-lived utility process. Original files are opened read-only.
const fs=require('node:fs'),f=fs.promises,p=require('node:path'),{DatabaseSync}=require('node:sqlite')
const base=p.join(__dirname,'ai'),D=768,S=224,area=S*S
const sharp=require('sharp')
sharp.concurrency(1);sharp.cache(false)
let ort,text,tokenizer,device=null,dmlUsed=false
const sessions=new Map()
async function session(name){
 ort??=require('onnxruntime-node')
 const gpu=!!device?.gpu&&name==='vision_model_fp16'
 if(gpu&&!ort.listSupportedBackends().some(x=>x.name==='dml'&&x.bundled))throw Error('DirectML 组件不可用')
 const options={executionProviders:gpu?[{name:'dml',deviceId:device.id},'cpu']:['cpu'],intraOpNumThreads:3,interOpNumThreads:1,logSeverityLevel:3}
 if(gpu){name='vision_model_fp16';options.enableMemPattern=false;options.executionMode='sequential'}
 return await ort.InferenceSession.create(p.join(base,'onnx',name+'.onnx'),options)
}
async function embed(s,input){
 const output=await s.run(input)
 const v=output.pooler_output.data
 if(v.length!==D)throw Error('模型输出维度异常')
 let n=0;for(const x of v)n+=x*x
 if(!Number.isFinite(n)||n<=0)throw Error('特征为空')
 n=Math.sqrt(n);return Float32Array.from(v,x=>x/n)
}
async function words(str){
 text??=await session('text_model_int8')
 if(!tokenizer){
  const {Tokenizer}=require('@huggingface/tokenizers')
  const json=n=>JSON.parse(fs.readFileSync(p.join(base,n+'.json'),'utf8'))
  tokenizer=new Tokenizer(json('tokenizer'),json('tokenizer_config'))
 }
 const tokens=tokenizer.encode(str.trim().toLowerCase().replace(/\s+/g,' ')).ids
 const ids=new BigInt64Array(64)
 ids.set(tokens.slice(0,64).map(BigInt));if(tokens.length>64)ids[63]=1n
 return embed(text,{input_ids:new ort.Tensor('int64',ids,[1,64])})
}
async function picture(file,fp=!!device?.gpu){
 const name=fp?'vision_model_fp16':'vision_model_uint8'
 let vision=sessions.get(name)
 if(!vision){
  try{vision=await session(name);sessions.set(name,vision)}
  catch(e){e.inference=true;throw e}
 }
 const data=await sharp(file,{limitInputPixels:80000000,failOn:'error',pages:1}).rotate().flatten({background:'#ffffff'}).toColourspace('srgb').removeAlpha().resize(S,S,{fit:'fill',kernel:'linear'}).raw().toBuffer()
 if(data.length!==area*3)throw Error('无法读取 RGB 图片')
 const x=new Float32Array(area*3)
 for(let i=0;i<area;i++)for(let j=0;j<3;j++)x[i+area*j]=data[i*3+j]/127.5-1
 try{
  const v=await embed(vision,{pixel_values:new ort.Tensor('float32',x,[1,3,S,S])})
  if(fp&&device?.gpu)dmlUsed=true
  return v
 }
 catch(e){e.inference=true;throw e}
}
function score(a,b){let n=0;for(let i=0;i<D;i++)n+=a[i]*b[i];return n}
const signature=async file=>{let t=await f.stat(file);return [t.size,t.mtimeMs,t.ctimeMs,t.ino].join(':')}
async function job(q,progress=()=>{}){
 device=q.plan
 if(q.test){
  const file=p.join(__dirname,'web','roxy.png')
  await picture(file)
  const t=Date.now()
  for(let i=0;i<3;i++)await picture(file)
  return {test:true,ms:Math.round((Date.now()-t)/3),dmlUsed}
 }
 const db=new DatabaseSync(p.join(q.dir,'SigLIP2-b16-v1.sqlite'))
 try{
 db.exec('PRAGMA journal_mode=WAL;PRAGMA synchronous=NORMAL;CREATE TABLE IF NOT EXISTS vectors(path TEXT PRIMARY KEY,sig TEXT,v BLOB)')
 const read=db.prepare('SELECT sig,v FROM vectors WHERE path=? AND sig IN (?,?)')
 const write=db.prepare('INSERT OR REPLACE INTO vectors VALUES(?,?,?)')
 const find=(path,sig)=>{
  const r=read.get(path,sig,'fp16:'+sig)
  return r?.v?.byteLength===D*4?{fp:r.sig.startsWith('fp16:'),vec:new Float32Array(r.v.slice().buffer)}:null
 }
 const refs=new Map()
 const unique=new Map(),hits=new Map()
 for(let row of q.rows){
  let a=unique.get(row.file)
  if(!a)unique.set(row.file,a=[])
  a.push(row)
 }
 let total=unique.size,done=0,cached=0,failed=0,last=0,skipped=[],query=null
 const note=(phase)=>progress({phase,total,done,failed,cached})
 if(q.text){note('理解描述');query=await words(q.text);await text.release();text=null;tokenizer=null}
 if(q.file){
  note('分析参考图')
  const hit=find(q.file,await signature(q.file))
  if(hit)refs.set(hit.fp,hit.vec)
 }
 for(const [file,links] of unique){
  if(Date.now()-last>180){last=Date.now();note('建立本地索引')}
  try{
   const sig=await signature(file)
   const hit=find(file,sig),fp=hit?hit.fp:!!device?.gpu
   let vec=hit?.vec
   if(!vec){
    if(!sessions.size)note(fp?'加载 DirectML 视觉模型':'加载 CPU 视觉模型')
    vec=await picture(file,fp)
    if(sig!==await signature(file))throw Error('图片正在变化')
    write.run(file,(fp?'fp16:':'')+sig,Buffer.from(vec.buffer))
   }else cached++
   if(query||q.file){
    if(q.file&&!refs.has(fp)){
     try{refs.set(fp,await picture(q.file,fp))}
     catch(e){e.reference=true;throw e}
    }
    const value=score(query||refs.get(fp),vec)
    for(const {id,slot} of links){
     if(q.exclude===id)continue
     if(!hits.has(id)||hits.get(id).value<value)hits.set(id,{id,slot,value})
    }
   }
  }catch(e){
   if(e.inference||e.reference||e.code==='SQLITE_ERROR'||e.code==='ERR_SQLITE_ERROR')throw e
   if(skipped.length<4)skipped.push(p.basename(file)+' · '+e.message.slice(0,120));failed++
  }
  done++
 }
 return {total,cached,failed,skipped,dmlUsed,results:[...hits.values()].sort((a,b)=>b.value-a.value).slice(0,120)}
 }finally{db.close()}
}
module.exports={job,words,picture,score}
if(require.main===module||process.parentPort){
 const port=process.parentPort
 const send=m=>port?port.postMessage(m):process.send(m)
 const start=async q=>{
  try{send({result:await job(q,x=>send({progress:x}))})}
  catch(e){send({error:e.message})}
 }
 if(port)port.once('message',e=>start(e.data));else process.once('message',start)
}

// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const p=require('node:path'),f=require('node:fs/promises'),{execFile}=require('node:child_process'),crypto=require('node:crypto')
const tools=p.join(__dirname,'media-tools')
const input=['-protocol_whitelist','file','-format_whitelist','mov,matroska,webm,avi,asf,flv,mpeg,mpegts,mpegvideo,ogg,mp3,mp2,wav,flac,aac,aiff,ac3,eac3,ape,wv,amr,h264,hevc,image2,image2pipe,png_pipe,jpeg_pipe,tiff_pipe,psd_pipe,ppm_pipe,pgm_pipe,pbm_pipe,pcx_pipe,jpeg2000_pipe,exr_pipe,jpegxl_pipe,webp_pipe,bmp_pipe,gif,apng,ico','-max_alloc','134217728','-threads','2']
function run(name,args,signal){
 return new Promise((ok,no)=>execFile(p.join(tools,name+'.exe'),['-v','error',...args],{windowsHide:true,signal,timeout:name==='ffprobe'?9000:50000,maxBuffer:131072},(err,out)=>err?no(Error(signal.aborted?'已停止':err.killed?'预览超时，请打开原件':'解码失败，文件可能损坏或编码不支持')):ok(out)))
}
const tasks=new Map(),tickets=new Map(),queue=[]
let running=false
async function pump(){
 if(running)return
 running=true
 while(queue.length){
 const task=queue.shift()
 try{task.control.signal.throwIfAborted();task.ok(await task.work(task.control.signal))}
 catch(e){task.no(e)}finally{if(tasks.get(task.key)===task)tasks.delete(task.key)}
 }
 running=false
}
function cancel(all=false){
 for(const task of tasks.values())if(all||task.foreground)task.control.abort()
}
let budget=0,playing=null
async function prune(dir){
 if(budget>=64*1048576)return
 const files=[]
 for(const name of await f.readdir(dir)){
 if(!/^[0-9a-f]{64}(?:\.part)?\.(png|webm|wav)$/.test(name))continue
 const file=p.join(dir,name),stat=await f.stat(file).catch(()=>null)
 if(stat)files.push({file,...stat})
 }
 let sum=0
 for(const x of files.sort((a,b)=>Number(b.file===playing)-Number(a.file===playing)||b.mtimeMs-a.mtimeMs)){
 if(x.file===playing){sum+=x.size;continue}
 if(p.basename(x.file).includes('.part.')||sum+x.size>448*1048576)await f.unlink(x.file)
 else sum+=x.size
 }
 budget=512*1048576-sum
}
async function make(root,file,kind,start=0,foreground=true){
 if(!p.isAbsolute(file)||file.startsWith('\\\\')||file.includes('%')&&require('./formats').get(file)?.kind==='image')throw Error('此路径不适合本地解码')
 const stat=await f.stat(file).catch(()=>null)
 if(!stat?.isFile()||!stat.size)throw Error('原文件为空或已移动')
 const still=kind==='image'||kind==='poster'||kind==='wave'
 if(stat.size>(kind==='image'?512*1048576:100*1024**3))throw Error('文件过大，请用默认程序打开')
 const offset=still?0:Math.min(604800,Math.max(0,Math.floor(Number(start)||0)))
 const suffix=still?'png':kind==='audio'?'wav':'webm'
 const key=crypto.createHash('sha256').update(JSON.stringify([file,stat.size,stat.mtimeMs,stat.ctimeMs,kind,offset])).digest('hex')
 const dir=p.join(root,'MediaPreview-v1'),path=p.join(dir,key+'.'+suffix)
 const prev=tasks.get(key)
 if(prev&&!prev.control.signal.aborted)return prev.promise
 if(queue.length>64&&!foreground)throw Error('等待下次加载')
 const task={key,kind,foreground,control:new AbortController()}
 task.promise=new Promise((ok,no)=>Object.assign(task,{ok,no}))
 task.work=async signal=>{
 await f.mkdir(dir,{recursive:true});if(p.resolve(await f.realpath(dir)).toLowerCase()!==p.resolve(dir).toLowerCase())throw Error('缓存路径不安全')
 const reused=await f.stat(path).then(x=>x.size>0,()=>false)
 let duration=null
 if(!still&&kind!=='hover')duration=Number(await run('ffprobe',[...input,'-show_entries','format=duration','-of','csv=p=0','-i',file],signal).catch(()=>''))||null
 signal.throwIfAborted()
 if(!reused){
 await prune(dir)
 const tmp=p.join(dir,key+'.part.'+suffix)
 const limit=kind==='poster'?512:2048
 const opts=kind==='wave'?['-filter_complex','[0:a:0]atrim=end=6,aresample=8000,showwavespic=s=480x240:colors=0x8567cf:scale=sqrt[v]','-map','[v]','-frames:v','1','-update','1']:still?['-map','0:v:0','-frames:v','1','-vf','scale=min('+limit+'\\,iw):min('+limit+'\\,ih):force_original_aspect_ratio=decrease,format=rgba','-update','1']:
 kind==='hover'?['-map','0:V:0','-an','-t','5','-vf','fps=12,scale=min(360\\,iw):min(360\\,ih):force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p','-c:v','libvpx','-deadline','realtime','-cpu-used','7','-b:v','360k']:
 kind==='audio'?['-map','0:a:0','-t','20','-ac','2','-ar','44100','-c:a','pcm_s16le']:
 ['-map','0:V:0','-map','0:a:0?','-t','20','-vf','fps=24,scale=min(960\\,iw):min(540\\,ih):force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p','-c:v','libvpx','-deadline','realtime','-cpu-used','6','-b:v','1300k','-c:a','libopus','-ac','2']
 try{
 await run('ffmpeg',['-nostdin','-n','-filter_threads','1',...input,...(kind==='wave'?['-t','6']:[]),...(offset?['-ss',String(offset)]:[]),'-i',file,'-map_metadata','-1','-sn','-dn',...opts,'-threads','2','-fs','48000000',tmp],signal)
 signal.throwIfAborted()
 const s=await f.stat(tmp)
 if(!s.size||s.size>64*1048576)throw Error('没有可用预览')
 await f.rename(tmp,path);budget-=s.size
 }finally{await f.unlink(tmp).catch(()=>{})}
 }
 if(!still&&kind!=='hover')playing=path; tickets.set(key,{file,path})
 if(tickets.size>400)tickets.delete(tickets.keys().next().value)
 return {path,key,offset,duration,reused}
 }
 tasks.set(key,task)
 if(foreground)queue.unshift(task);else queue.push(task)
 pump()
 return task.promise
}
module.exports={make,cancel,stopHover(){for(const t of tasks.values())if(t.kind==='hover')t.control.abort()},lookup(key,file){const t=tickets.get(key);return t?.file===file?t.path:null}}


module.exports.safeInput=input

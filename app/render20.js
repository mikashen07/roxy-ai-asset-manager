// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const {dialog}=require('electron'),{spawn,execFile}=require('node:child_process')
const p=require('node:path'),f=require('node:fs/promises'),crypto=require('node:crypto'),os=require('node:os')
const tools=p.join(__dirname,'media-tools'),input=require('./decode').safeInput
const clamp=(x,min,max,d=0)=>Math.min(max,Math.max(min,Number.isFinite(+x)?+x:d))
const n=(x,d=0)=>Math.round(clamp(x,0,16384,d))
const tone=(x)=>clamp(x,-100,100)/100
const even=x=>Math.max(2,2*Math.floor(x/2))
async function probe(a){
 if(!['image','video'].includes(a.type)||a.file.startsWith('\\\\')||a.file.includes('%'))throw Error('请使用本地图片或视频，文件名不能含 %')
 const stat=await f.stat(a.file)
 if(stat.size!==a.size||stat.mtimeMs!==a.time)throw Error('源文件已更改，请刷新')
 const json=await new Promise((ok,no)=>execFile(p.join(tools,'ffprobe.exe'),['-v','error',...input,'-show_entries','format=duration:stream=width,height,codec_type,codec_name,duration:stream_side_data=rotation','-of','json','-i',a.file],{windowsHide:true,timeout:12000,maxBuffer:262144},(e,out)=>e?no(Error('暂不支持编辑此编码')):ok(out)))
 const data=JSON.parse(json),s=data.streams.find(x=>x.codec_type==='video')
 if(!s?.width||!s.height||s.width*s.height>64000000)throw Error('无法编辑或尺寸超过限制')
 let width=s.width,height=s.height
 if(Math.abs(s.side_data_list?.[0]?.rotation||0)%180===90)[width,height]=[height,width]
 if(a.type==='image')try{
 const meta=await require('sharp')(a.file,{limitInputPixels:64000000}).metadata()
 if(meta.orientation>=5)[width,height]=[meta.height,meta.width]
 }catch{}
 const duration=a.type==='video'?Number(data.format.duration||s.duration):0
 if(a.type==='video'&&(!Number.isFinite(duration)||duration<=0))throw Error('未能读取视频时长')
 return {width,height,duration,audio:data.streams.some(x=>x.codec_type==='audio'),type:a.type}
}
function graph(c,w,h,ow,oh,video,hasOverlay,preview,atTime){
 const filters=[],pieces=[]
 const portion=(x,d)=>clamp(x,0,100,d)/100
 const x=Math.min(w-2,Math.round(w*portion(c.x,0))),y=Math.min(h-2,Math.round(h*portion(c.y,0)))
 const cw=Math.max(2,Math.min(w-x,Math.round(w*portion(c.cw,100)))),ch=Math.max(2,Math.min(h-y,Math.round(h*portion(c.ch,100))))
 filters.push('setpts=PTS-STARTPTS','format=rgba','crop='+[cw,ch,x,y].join(':'))
 if(c.rot===90)filters.push('transpose=clock')
 if(c.rot===180)filters.push('vflip','hflip')
 if(c.rot===270)filters.push('transpose=cclock')
 if(c.flip)filters.push('hflip')
 if(c.flipY)filters.push('vflip')
 filters.push('scale='+ow+':'+oh+':flags=lanczos','format=rgba')
 const preset=({warm:[.13,.08],cool:[-.14,.04],mono:[0,-1],film:[.08,-.24]})[c.filter]||[0,0]
 const t=tone(c.temp)+preset[0],hue=tone(c.hue),ex=2**(tone(c.exposure)*2),bright=tone(c.light)*95,contrast=1+tone(c.contrast)*.95,hi=tone(c.high)*90,lo=tone(c.low)*90,sat=Math.max(0,1+tone(c.sat)+preset[1])
 const lut=delta=>"'clip((val*"+ex+"-127.5)*"+contrast+"+127.5+("+Number(bright+delta).toFixed(4)+")+("+hi+")*pow(val/255,2)+("+lo+")*pow(1-val/255,2),0,255)'"
 if(t||ex!==1||bright||contrast!==1||hi||lo)filters.push('lutrgb=r='+lut(t*40)+':g='+lut(0)+':b='+lut(-t*40))
 let chain='[0:v:0]'+filters.join(',')
 const sharp=clamp(c.sharp,0,100)/40
 if(sat!==1||hue||sharp&&Math.min(ow,oh)>=8){
 chain+='[rgba];[rgba]split[base][keep];[keep]alphaextract[alpha];[base]format=yuv444p,hue=h='+(hue*180)+':s='+sat
 if(sharp&&Math.min(ow,oh)>=8)chain+=',unsharp=5:5:'+sharp
 chain+=',format=rgb24[rgb];[rgb][alpha]alphamerge,format=rgba'
 }
 for(const [i,b] of (Array.isArray(c.boxes)?c.boxes:[]).slice(0,10).entries()){
 const bx=Math.min(ow-2,Math.floor(ow*portion(b.x,0))),by=Math.min(oh-2,Math.floor(oh*portion(b.y,0))),bw=Math.max(2,Math.min(ow-bx,Math.ceil(ow*portion(b.w,10)))),bh=Math.max(2,Math.min(oh-by,Math.ceil(oh*portion(b.h,10))))
 const block=clamp(b.block,3,120,18)
 const time=video?":enable='between(t+"+atTime+","+clamp(b.start,0,864000)+","+clamp(b.end,0,864000,864000)+")'":''
 chain+='[s'+i+'];[s'+i+']split[a'+i+'][b'+i+'];[b'+i+']crop='+[bw,bh,bx,by].join(':')+',scale='+Math.max(1,Math.round(bw/block))+':'+Math.max(1,Math.round(bh/block))+':flags=area,scale='+bw+':'+bh+':flags=neighbor'+(b.mi?'[pix'+i+'];['+b.mi+':v]format=rgba,alphaextract,scale='+ow+':'+oh+'[mask'+i+'];[pix'+i+'][mask'+i+']alphamerge':'')+'[m'+i+'];[a'+i+'][m'+i+']overlay='+bx+':'+by+':format=rgb'+time+',format=rgba'
 }
 if(hasOverlay)chain+='[paint];[1:v]format=rgba,scale='+ow+':'+oh+'[decal];[paint][decal]overlay=0:0:format=rgb,format=rgba'
 if(video)chain+=',setpts=PTS/'+clamp(c.speed,.5,2,1)
 if(preview&&(video||ow*oh>8294400))chain+=",scale='min(1920,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2"
 return chain+'[out]'
}
module.exports=(lib,win)=>{
 let active
 async function sticker(){
 const d=await dialog.showOpenDialog(win,{title:'导入贴纸',properties:['openFile'],filters:[{name:'图片',extensions:['jpg','jpeg','png','webp']}]})
 if(d.canceled)return
 const data=await require('sharp')(d.filePaths[0],{limitInputPixels:40000000}).rotate().resize(2048,2048,{fit:'inside',withoutEnlargement:true}).png().toBuffer()
 return 'data:image/png;base64,'+data.toString('base64')
 }
 async function render(a,q,dir){
 const save=q.mode==='save',video=a.type==='video',clip=video&&q.mode==='clip',movie=video&&(save||clip)
 if(active?.save)throw Error('正在导出，请等待或取消')
 active?.abort()
 const ctrl=active=new AbortController();ctrl.save=save
 const c=q.c||{},uuid=crypto.randomUUID(),work=await f.mkdtemp(p.join(os.tmpdir(),'roxy-edit-'))
 const ext=movie?'mp4':save&&['png','jpg','webp'].includes(c.format)?c.format:'png'
 const tmp=p.join(save?dir:work,'.'+uuid+'.tmp.'+ext)
 try{
 const meta=await probe(a)
 const sw=video?even(n(c.width,meta.width)):n(c.width,meta.width),sh=video?even(n(c.height,meta.height)):n(c.height,meta.height)
 if(sw<2||sh<2||sw*sh>(video?16800000:40000000))throw Error('输出尺寸超出范围')
 if(save){await f.mkdir(dir,{recursive:true});if(p.resolve(await f.realpath(dir)).toLowerCase()!==p.resolve(dir).toLowerCase())throw Error('保存目录已改变')}
 const start=video?clamp(c.start,0,meta.duration):0,end=video?clamp(c.end,0,meta.duration,meta.duration):0
 if(video&&end-start<.08)throw Error('结束时间必须大于起点')
 const speed=clamp(c.speed,.5,2,1),point=video&&!save?clamp(q.at,start,Math.max(start,end-.08),start):start
 const duration=clip?Math.min(end-point,5*speed):end-start
 const args=['-hide_banner','-loglevel','error','-nostdin','-n','-filter_complex_threads','2','-progress','pipe:1',...input]
 if(video)args.push('-ss',String(point),'-t',String(duration))
 args.push('-i',a.file)
 if(q.layer){
 const b=Buffer.from(q.layer,'base64')
 if(b.length>24000000||b.toString('hex',0,8)!=='89504e470d0a1a0a'||b.readUInt32BE(16)*b.readUInt32BE(20)>17000000)throw Error('贴纸图层过大')
 const path=p.join(work,'layer.png');await f.writeFile(path,b,{flag:'wx'});args.push('-threads','1','-i',path)
 }
 let mi=q.layer?2:1
 for(const [i,b] of (c.boxes||[]).slice(0,10).entries()){
 delete b.mi;if(!b.points)continue
 const bytes=Buffer.from(q.masks[i],'base64');if(bytes.length>12000000||bytes.toString('hex',0,8)!=='89504e470d0a1a0a')throw Error('笔迹过大')
 const file=p.join(work,'mask'+i+'.png');await f.writeFile(file,bytes);args.push('-threads','1','-i',file);b.mi=mi++
 }
 args.push('-filter_complex',graph(c,meta.width,meta.height,sw,sh,video,!!q.layer,!save,point),'-map','[out]','-map_metadata','-1','-map_chapters','-1','-sn','-dn')
 if(movie){
 if(meta.audio)args.push('-map','0:a:0?','-af','asetpts=PTS-STARTPTS,atempo='+speed,'-c:a','aac','-b:a','192k')
 args.push('-c:v','libx264','-preset',clip?'ultrafast':'veryfast','-crf',clip?'23':'18','-pix_fmt','yuv420p','-fps_mode','vfr','-movflags','+faststart','-t',String(duration/speed))
 if(clip)args.push('-fs','32000000')
 }else{
 args.push('-frames:v','1')
 if(ext==='webp')args.push('-c:v','libwebp','-lossless','1')
 else args.push('-update','1',...(ext==='jpg'?['-q:v','2']:['-pix_fmt','rgba']))
 }
 args.push('-threads','2',tmp)
 ctrl.signal.throwIfAborted()
 await new Promise((ok,no)=>{
 let error='',last=0
 const proc=spawn(p.join(tools,'ffmpeg.exe'),args,{windowsHide:true,stdio:['ignore','pipe','pipe']})
 const timer=setTimeout(()=>proc.kill(),save?7200000:45000)
 ctrl.signal.addEventListener('abort',()=>proc.kill(),{once:true})
 proc.stderr.on('data',x=>{if(error.length<600)error+=x})
 proc.stdout.on('data',x=>{const m=String(x).match(/out_time_us=(\d+)/)
 if(save&&movie&&m&&Date.now()-last>250&&!win.isDestroyed()){last=Date.now();win.webContents.send('renderProgress',Math.min(99,Math.round(Number(m[1])*speed/10000/duration)))}})
 proc.on('error',no)
 proc.on('close',code=>{clearTimeout(timer);code===0?ok():no(Error(ctrl.signal.aborted?'已取消':'处理失败 '+error.slice(0,350)))})
 })
 ctrl.signal.throwIfAborted()
 const size=(await f.stat(tmp)).size
 if(!size)throw Error('没有可导出的帧')
 if(!save){
 if(size>33554432)throw Error('预览过大')
 return 'data:'+(movie?'video/mp4':'image/png')+';base64,'+(await f.readFile(tmp)).toString('base64')
 }
 const st=await f.stat(a.file)
 if(st.size!==a.size||st.mtimeMs!==a.time)throw Error('原件已改变，停止保存')
 const target=p.join(dir,p.parse(a.file).name.slice(0,72)+'-编辑-'+uuid.slice(0,12)+'.'+ext)
 ctrl.signal.throwIfAborted()
 await f.link(tmp,target)
 return target
 }finally{
 if(active===ctrl)active=null
 await f.unlink(tmp).catch(()=>{})
 for(let i=0;i<10;i++)await f.unlink(p.join(work,'mask'+i+'.png')).catch(()=>{});await f.unlink(p.join(work,'layer.png')).catch(()=>{})
 await f.rmdir(work).catch(()=>{})
 }
 }
 return {render,probe,sticker,stop:()=>active?.abort()}
}

// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const $=x=>document.getElementById(x), api=window.library.call
const E=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const I=x=>'<i data-lucide="'+x+'"></i>'
const btn=(a,x='',icon='',style='',id='',title='')=>'<button data-a="'+a+'" data-id="'+E(id)+'" class="'+style+'" title="'+E(title||x)+'">'+(icon?I(icon):'')+E(x)+'</button>'
const sq=(a,icon,id='',tip='',cls='plain')=>btn(a,'',icon,'square '+cls,id,tip)
const icons=()=>{
 const pending=document.querySelectorAll('i[data-lucide]')
 if(!pending.length)return
 for(const el of pending)el.setAttribute('data-icon219',el.getAttribute('data-lucide'))
 lucide.createIcons({nameAttr:'data-icon219'})
 for(const el of document.querySelectorAll('[data-icon219]'))el.removeAttribute('data-icon219')
}
const cat={all:'全部馆藏',fav:'我的收藏',authors:'按作者浏览',loras:'LoRA 画廊',base_models:'底模',checkpoints:'整合底模',diffusion_models:'扩散模型',vae:'VAE',controlnet:'ControlNet',more:'更多模型',text_encoders:'文本编码器',clip_vision:'视觉编码器',upscale_models:'放大模型',embeddings:'嵌入向量',other:'其他模型',input:'输入素材',temp:'临时预览',workflows:'工作流',ref_images:'独立效果图索引',ref_notes:'独立说明索引',output:'生成作品',assets:'通用素材',models:'所有模型目录',comfy:'ComfyUI 根目录'}
const kinds={image:'图片',video:'视频',audio:'音频',doc:'文档',model:'模型',archive:'压缩包',design:'设计文件',other:'其他'}
const marks={image:'image',video:'film',audio:'music',doc:'file-text',model:'box',archive:'file-archive',design:'pen-tool',other:'file'}
const more=['text_encoders','clip_vision','upscale_models','embeddings','other']
const size=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(2)+' GB'
const date=n=>new Date(n).toLocaleDateString('zh-CN')
let checking=false;let state={items:[],roots:[],errors:[],dir:''},tab=localStorage.tab||'loras',sort=localStorage.sort||'cover',view=localStorage.view||'grid',filter={},page=1,busy=false,timer,record,at=0,dirty=false,tick=0,screen='',searchTimer,scopeTimer
const toast=(msg,ms=2600)=>{
 let t=$('toast')
 ;($('dialog').open?$('dialog'):document.body).appendChild(t)
 clearTimeout(timer);t.innerText=msg;t.hidden=false;timer=setTimeout(()=>t.hidden=true,ms)
}
const tags=s=>(s||'').split(/[,，、;；\n]+/).map(t=>t.trim()).filter(Boolean)
const media=(a,slot=0,full=false)=>'roxy://'+(full?'view':'thumb')+'/'+a.id+'/'+slot+'?v='+state.rev+'-'+(a.ver||0)
const dragAttrs=(a,slot)=>' draggable="true" data-drag-record="'+E(a.id)+'" data-drag-slot="'+E(slot)+'" title="按住左键拖出原文件"'
document.addEventListener('dragstart',e=>{
 const img=e.target.closest?.('[data-drag-record]')
 if(!img)return
 e.preventDefault()
 const slot=img.dataset.dragSlot
 window.library.startDrag(img.dataset.dragRecord,slot==='original'?slot:Number(slot))
})
window.library.dragError(msg=>toast(msg))
function match(a,k){return k==='authors'?a.type==='model':k==='all'||k==='fav'&&a.fav||k==='more'&&more.includes(a.cat)||k==='base_models'&&['checkpoints','diffusion_models'].includes(a.cat)||k===a.cat}
function nav(){
 const counts=Object.create(null),authors=new Set()
 for(const a of state.items){
 counts[a.cat]=(counts[a.cat]||0)+1
 if(a.fav)counts.fav=(counts.fav||0)+1
 if(a.type==='model'&&a.author)authors.add(authorKey(a))
 }
 counts.all=state.items.length;counts.authors=authors.size
 counts.base_models=(counts.checkpoints||0)+(counts.diffusion_models||0)
 counts.more=more.reduce((n,k)=>n+(counts[k]||0),0)

 counts.projects=studioData().projects.length
 let s=''
 for(let r of [['all','layout-grid'],['fav','heart'],['projects','folder-kanban'],['output','clapperboard'],['edits','scissors'],'模型馆',['loras','images'],['authors','users'],['base_models','box'],['checkpoints','box'],['diffusion_models','layers-3'],['vae','scan-line'],['controlnet','sliders-horizontal'],['more','boxes'],'素材馆',['input','image-down'],['workflows','workflow'],['temp','timer'],['assets','folder-open']]){
  if(typeof r==='string')s+='<div class="section">'+r+'</div>'
  else s+='<button data-a="tab" data-id="'+r[0]+'" class="'+(['checkpoints','diffusion_models'].includes(r[0])?'subnav ':'')+(tab===r[0]?'on':'')+'">'+I(r[1])+'<span>'+cat[r[0]]+'</span><small>'+(counts[r[0]]||0)+'</small></button>'
 }
 if($('nav')._nav19!==s){$('nav')._nav19=s;$('nav').innerHTML=s}
 $('manage').innerHTML='<button data-a="dSettings">'+I('radio')+'<span id="liveText">'+liveLabel()+'</span></button>'+btn('folders','目录管理','folders')+btn('dupes','模型查重','copy-check')+'<div class="status"><span class="dot '+(state.errors.length?'warn':'')+'"></span><span id="status">'+(busy?'刷新中…':state.errors.length?'有 '+state.errors.length+' 个路径未读取':'v2.1.9 · 本地索引 '+state.items.length+' 项')+'</span></div>'
}
function landing(){
 const opts=[['loras','images','只索引 LoRA','选中已有的 LoRA 文件夹，自动匹配同名效果图，也识别单 LoRA 子文件夹中的图片和说明。'],['folder','folder-open','打开馆藏目录','新模型和素材放到专属目录，点刷新即可收录。'],['assets','shapes','添加其他素材','索引参考图、音效、剪辑素材、工程文件或文档。']]
 return '<div class="hero"><div class="kicker">ROXY　 /　 LOCAL LIBRARY</div><h2>从效果图找到想用的 LoRA</h2><p>选择 ComfyUI 文件夹，收录模型、输入素材与生成作品。<br>文件留在原处，不占用第二份模型空间。</p><div class="row">'+btn('pick','索引 ComfyUI','folder-plus','','comfy')+btn('openDetect','检测本机目录','scan-search','ghost')+'</div></div><h3 style="margin-top:28px">其他收录方式</h3><div class="quick">'+opts.map(([k,i,t,d],j)=>'<button data-a="'+(k==='folder'?'root':'pick')+'" data-id="'+k+'"><div class="split"><span class="symbol c'+j+'">'+I(i)+'</span>'+I('arrow-up-right')+'</div><h3>'+t+'</h3><p>'+d+'</p></button>').join('')+'</div><div class="hint">'+I('lightbulb')+'例如把 Ink.safetensors 与 Ink.preview.png、Ink.txt 放在同一目录，或在卡片里手动添加效果图和作者介绍。</div>'
}
function drop(key,label,values){
 return '<select data-filter="'+key+'" title="'+label+'"><option value="">'+label+'</option>'+values.map(v=>{let [k,t]=Array.isArray(v)?v:[v,v];return '<option value="'+E(k)+'" '+(filter[key]===k?'selected':'')+'>'+E(t)+'</option>'}).join('')+'</select>'
}
let searchText=new WeakMap()
function queryMatch(a,q){
 if(!q)return true
 let text=searchText.get(a)
 if(text===undefined){
 text=[a.title,a.name,a.author,a.trigger,a.version,a.base,a.tags,a.ext,a.sub,a.source,decorate(a),cat[a.cat]].join(' ').toLowerCase()
 searchText.set(a,text)
 }
 return q.every(t=>text.includes(t))
}
function clearSearch(){clearTimeout(searchTimer);clearTimeout(scopeTimer);$('search').value='';$('scope-search').value=''}
function start202(){
 const d=document.createElement('dialog');d.className='pick202'
 d.innerHTML='<div class="row"><h2>开始编辑</h2><div class="push"></div><button id="local202" class="primary">选择本地文件</button><button id="exit202">取消</button></div><p>从馆藏或本机选择图片、视频。原件只读，保存后副本进入编辑区。</p><input type="search" placeholder="搜索馆藏图片或视频"><div class="choices202"></div>'
 document.body.append(d);d.onclose=()=>d.remove();d.showModal()
 const input=d.querySelector('input'),list=d.querySelector('.choices202')
 const items=state.items.filter(x=>['image','video'].includes(x.type)).sort((a,b)=>b.time-a.time)
 function render(){
 let rows=items.filter(x=>(x.title+' '+x.name+' '+x.ext+' '+x.sub).toLowerCase().includes(input.value.trim().toLowerCase())),i=0
 list.innerHTML=rows.length?'':'没有匹配的馆藏，可选择本地文件'
 function next(){
 list.querySelector('.next202')?.remove()
 list.insertAdjacentHTML('beforeend',rows.slice(i,i+36).map(a=>'<button data-src202="'+E(a.id)+'" title="'+E(a.name+'.'+a.ext)+'"><img loading="lazy" src="'+media(a,a.count?0:'original')+'"><span class="cut">'+E(a.title||a.name)+'</span><small>'+E(a.ext)+'</small></button>').join(''))
 i+=36;if(i<rows.length)list.insertAdjacentHTML('beforeend','<button class="next202">更多</button>')
 }
 list.onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.classList.contains('next202'))return next();d.close();openEdit20(rows.find(a=>a.id===b.dataset.src202)).catch(fail)}
 next()
 }
 input.oninput=render;render()
 $('exit202').onclick=()=>d.close()
 $('local202').onclick=async()=>{try{const a=await api('external20');if(a){d.close();await openEdit20(a)}}catch(e){d.close();fail(e)}}
}
function summary202(a){
 const m=a.meta,f=a.cloud?.fields||{},name=(m.title&&m.title!==a.name?m.title:f.title)||m.title||a.name
 return '<h2 style="overflow-wrap:anywhere">'+E(name)+'</h2><div class="brief202"><div>底模　'+E(m.base||f.base||'未注明')+'</div><div>推荐权重　'+E(String(a.cloud?.weight?.value??'未注明'))+'</div><div>作者　'+E(m.author||f.author||'未注明')+'</div><div>触发词　'+E(m.trigger||f.trigger||'未注明')+'</div><div class="row wrap">'+(m.trigger||f.trigger?btn('copyTrigger','复制触发词','copy','primary'):'')+btn('copyName','复制文件名','copy')+'</div></div><details><summary>文件名与路径</summary><div class="path">'+E(a.file)+'</div></details>'
}


let focus217=null,timer217
function clear217(){
 clearTimeout(timer217)
 focus217?.classList.remove('shown217')
 focus217=null
}
function switches217(){
 const option=(key,label,title,on,disabled)=>'<label class="hover214" title="'+title+'"><input type="checkbox" role="switch" id="'+key+'" '+(on?'checked ':'')+(disabled?'disabled':'')+'>'+label+'</label>'
 const on=localStorage.mask217!=='off'
 return '<div class="modes217">'+option('mask217','封面遮挡','仅遮挡 PG-13 及以上的浏览封面，详情和原件不变',on,false)+option('peek217','悬停解除模糊','鼠标停留片刻，仅显示当前封面',localStorage.peek217==='on',!on)+'</div>'
}
function update217(){
 clear217()
 const off=localStorage.mask217==='off'
 document.documentElement.classList.toggle('clear217',off)
 if($('peek217'))$('peek217').disabled=off
}
update217()
document.addEventListener('change',e=>{
 const el=e.target
 if(!['mask217','peek217'].includes(el.id))return
 localStorage[el.id]=el.checked?'on':'off';update217()
})
function aim217(e){
 if(e.pointerType!=='mouse'||e.buttons||localStorage.mask217==='off'||localStorage.peek217!=='on')return
 const box=e.target.closest('.cover,.part216,.vcard>div')
 if(!box||!box.querySelector('img.blur215')||box===focus217)return
 clear217();focus217=box
 timer217=setTimeout(()=>{
 if(focus217===box&&box.isConnected&&box.matches(':hover')&&!document.hidden&&document.hasFocus())box.classList.add('shown217')
 },420)
}
document.addEventListener('pointerover',aim217)
document.addEventListener('pointerout',e=>{if(focus217&&!focus217.contains(e.relatedTarget))clear217()})
for(const event of ['pointerdown','dragstart','visibilitychange','scroll','keydown','wheel','pointercancel'])document.addEventListener(event,clear217,true)
for(const event of ['blur','resize','pagehide'])window.addEventListener(event,clear217)
function rateBatch217(){
 if(!chosen.size)return toast('请先勾选素材')
 const ids=[...chosen]
 openPop('<h2>设置评级 · '+ids.length+' 项</h2><p>图片标记原图，模型标记当前封面。无封面模型、其他文件和不可用项将跳过。仅保存本地标记，不修改原件。</p><label>本地评级<select id="grade217"><option value="-" disabled selected>请选择</option>'+['PG','PG-13','R','X','XXX',''].map(x=>'<option value="'+x+'">'+(x||'未评级（清除本地标记）')+'</option>').join('')+'</select></label><p>封面按本地和站点中较高的评级显示。</p><button class="primary" id="apply217" disabled>应用到所选项</button>','rateBatch217')
 const pick=$('grade217'),ok=$('apply217')
 pick.onchange=()=>ok.disabled=false
 ok.onclick=async()=>{
 ok.disabled=pick.disabled=true
 try{
 const {updates,skipped}=await api('batch217',{ids,grade:pick.value})
 const map=new Map(state.items.map(a=>[a.id,a]))
 for(const {id,levels216} of updates){const a=map.get(id);if(a)a.levels216=levels216}
 if(ok.isConnected)close()
 grid();toast('已设置 '+updates.length+' 项，跳过 '+skipped+' 项')
 }catch(e){ok.disabled=pick.disabled=false;fail(e)}
 }
}


let flow218=null,frame218=0
const endless218=()=>localStorage.flow218==='on'
function switch218(){
 return '<label class="hover214" title="接近底部时自动加载下一批，关闭后按页浏览"><input type="checkbox" role="switch" id="flow218" '+(endless218()?'checked':'')+'>无限滚动</label>'
}
function detach218(){
 cancelAnimationFrame(frame218);flow218=null
}
function schedule218(){
 if(!flow218)return
 cancelAnimationFrame(frame218)
 frame218=requestAnimationFrame(()=>draw218(false))
}
function mount218(rows,card){
 detach218()
 document.documentElement.classList.toggle('infinite218',endless218())
 const host=$('gallery').firstElementChild
 if(!rows.length||!host||!endless218())return
 flow218={rows,card,host,start:(page-1)*60,end:Math.min(page*60,rows.length),loaded:Math.min(page*60,rows.length)}
 draw218(true)
 schedule218()
}
function draw218(init){
 const f=flow218
 if(!f||!f.host.isConnected||!init&&document.querySelector('dialog[open]'))return
 const {host,rows,card}=f
 const first=host.firstElementChild
 if(!first)return
 const style=getComputedStyle(host)
 const cols=style.display==='grid'?style.gridTemplateColumns.split(' ').length:1
 const gap=parseFloat(style.rowGap)||0
 const stride=first.getBoundingClientRect().height+gap
 if(stride<=gap)return
 const top=host.getBoundingClientRect().top
 const index=Math.max(0,Math.min(f.loaded-1,Math.floor((edge218()-top)/stride)*cols))
 if(!init){
 page=Math.floor(index/60)+1
 if(top+Math.ceil(f.loaded/cols)*stride<=innerHeight+240&&f.loaded<rows.length)
 f.loaded=Math.min(rows.length,f.loaded+60)
 }
 const pos=init?(page-1)*60:index
 let lo=Math.max(0,Math.floor(pos/cols)*cols-Math.max(5,Math.ceil(40/cols))*cols)
 let hi=Math.min(f.loaded,lo+Math.max(150,cols*(Math.ceil(innerHeight/stride)+15)))
 if(!init&&f.cols===cols&&f.stride===stride&&pos-f.start>=Math.min(18,f.start)&&pos>=f.start&&f.end-pos>Math.max(28,cols*(Math.ceil(innerHeight/stride)+2))&&f.end<f.loaded)return
 if(!init&&f.cols===cols&&f.stride===stride&&f.end===f.loaded&&pos>=f.start+(f.start?18:0))return
 if(f.start!==lo||f.end!==hi){
 if(lo>=f.end||hi<=f.start)host.innerHTML=rows.slice(lo,hi).map(card).join('')
 else{
 for(let i=f.start;i<lo;i++)host.firstElementChild.remove()
 for(let i=f.end;i>hi;i--)host.lastElementChild.remove()
 if(lo<f.start)host.insertAdjacentHTML('afterbegin',rows.slice(lo,f.start).map(card).join(''))
 if(hi>f.end)host.insertAdjacentHTML('beforeend',rows.slice(f.end,hi).map(card).join(''))
 }
 icons()
 }
 host.style.paddingTop=lo/cols*stride+'px'
 host.style.paddingBottom=(Math.ceil(f.loaded/cols)-Math.ceil(hi/cols))*stride+'px'
 Object.assign(f,{start:lo,end:hi,cols,stride})
}
function edge218(){
 return 78+(endless218()?$('tools').offsetHeight:0)
}
function anchor218(){
 const el=$('gallery').querySelector('.grid,.list,.authorGrid')
 if(!el)return
 const children=[...el.children],node=children.find(n=>n.getBoundingClientRect().bottom>edge218())
 if(node)return {id:node.dataset.id,y:node.getBoundingClientRect().top,index:(flow218?.start??(page-1)*60)+children.indexOf(node)}
}
function restore218(a){
 if(!a)return
 const node=[...$('gallery').querySelectorAll('.tile,.authorCard')].find(n=>n.dataset.id===a.id)
 if(node)scrollBy(0,node.getBoundingClientRect().top-(a.y<edge218()-node.offsetHeight?edge218():a.y))
}
window.addEventListener('scroll',schedule218,{passive:true})
window.addEventListener('resize',schedule218)
document.addEventListener('change',e=>{
 if(e.target.id!=='flow218')return
 const a=anchor218()
 if(a)page=1+Math.floor(a.index/60)
 localStorage.flow218=e.target.checked?'on':'off'
 grid();restore218(a);$('flow218')?.focus({preventScroll:true})
})

document.addEventListener('close',schedule218,true)

function grid(reset=false){
 detach218()
 clear217()
 $('syncTop').hidden=!['loras','authors'].includes(tab)&&!syncRunning
 $('start202').hidden=tab!=='edits'||!state.items.some(a=>a.cat==='edits')
 document.querySelector('header [data-a=add]').style.display=tab==='edits'?'none':''
 document.body.classList.toggle('fill202',localStorage.fit202==='fill')
 document.body.style.setProperty('--tile202',(localStorage.size202||208)+'px')
 sort=localStorage['sort202'+tab]||localStorage.sort||(['temp','output','edits'].includes(tab)?'time':'cover')

 if(reset){page=1;scrollTo(0,0)}
 nav()
 if(tab==='projects'&&!currentProject()){visible=[];projectHome();return}
 const global=$('search').value.trim().toLowerCase(),local=$('scope-search').value.trim().toLowerCase(),q=tab==='all'?global:local
 $('scopebar').hidden=tab==='all';$('scope-search').placeholder='在 '+cat[tab]+' 中搜索名称、标签、分类…';$('scope-label').textContent='仅当前馆'
 const scope=tab==='projects'?projectScope():state.items.filter(a=>match(a,tab))
 const words19=q?q.split(/\s+/):null
 let arr=words19?scope.filter(a=>queryMatch(a,words19)):scope.slice()
 if(!q&&tab==='authors'){authorGallery(arr);return}
 const isModel=!['edits','projects','all','fav','input','output','temp','assets','workflows'].includes(tab)
 let host=state.roots.find(r=>r.cat===tab&&r.internal)
 let landingPage=!state.items.length&&!state.roots.some(r=>!r.internal)&&!q&&['loras','all'].includes(tab)
 shelfBar(scope,tab==='loras',landingPage)
 let opts=''
 const cache19=$('tools')._options19
 const key19=JSON.stringify([tab,projectId,sort,view,filter,scope.length,tick])
 const reuse19=reset&&q&&cache19?.key===key19&&cache19?.items===state.items&&cache19?.studio===state.studio&&cache19?.search===searchText
 if(!reuse19){
 if(scope.length||Object.values(filter).some(Boolean)){
  const facets={};const uniq=k=>facets[k]??=[...new Set(scope.flatMap(a=>k==='tags'?tags(a.tags):[a[k]]).filter(Boolean))].sort()
  const chips=(vals,key)=>vals.map(([k,t])=>btn('chip',t,'','chip '+((filter[key]||'')===k?'active':''),key+'|'+k)).join('')
  if(isModel){
   opts+=chips([['','全部'],['yes','有效果图'],['no','缺效果图']],'pic')
   if(tab==='more')opts+=drop('cat','模型类型',more.map(k=>[k,cat[k]]))
   if(uniq('base').length)opts+=drop('base','适配底模',uniq('base'))
  }else{
   opts+=drop('type','全部类型',Object.entries(kinds))
   if(uniq('cat').length>1)opts+=drop('cat','全部分类',uniq('cat').map(x=>[x,cat[x]]))
  }
  opts+=folderChoice(scope)
  let au=authorList(scope)
  if(au.length&&scope.some(a=>a.type==='model'||a.author))opts+=drop('by','全部作者',au.map(x=>[x.key,x.label+' ('+x.count+')']))
  if(tab==='loras')opts+=drop('cloudStatus','匹配状态',Object.entries(cloudLabels))
  if(uniq('tags').length)opts+=drop('tags','风格标签',uniq('tags'))
  if(uniq('source').length>1)opts+=drop('source','来源目录',uniq('source').map(s=>[s,s]))
  if(Object.values(filter).some(Boolean))opts+=sq('reset','x','','清除筛选')
  const videos214=scope.some(x=>x.type==='video')
  opts+='<div class="views214">'+switch218()+switches217()
  if(videos214)opts+='<label class="hover214" title="鼠标悬停在视频上时静音循环预览，移开即停止"><input type="checkbox" role="switch" id="hover212" '+(localStorage.hover212==='off'?'':'checked')+'>悬停预览</label>'
  opts+=(view==='grid'?sq('fit202',localStorage.fit202==='fill'?'minimize':'maximize','','切换完整显示 / 填充')+'<select id="size202" title="缩略图大小">'+[160,208,280].map((n,i)=>'<option value="'+n+'" '+(n===(+localStorage.size202||208)?'selected':'')+'>'+['小图','中图','大图'][i]+'</option>').join('')+'</select>':'')+'<select id="sort" title="排序">'+Object.entries({cover:'效果图优先',time:'最近修改',added:'最近收录',name:'名称 A–Z',size:'文件从大到小'}).map(([k,v])=>'<option '+(sort===k?'selected':'')+' value="'+k+'">'+v+'</option>').join('')+'</select><div class="group">'+sq('view','grid-2x2','grid','画廊',view==='grid'?'active':'')+sq('view','list','list','列表',view==='list'?'active':'')+'</div>'
  opts+='</div>'
 }
 $('tools').innerHTML=opts
 $('tools')._options19={key:key19,items:state.items,studio:state.studio,search:searchText}
 }
 const rules=Object.entries(filter);if(rules.length)arr=arr.filter(a=>rules.every(([k,v])=>!v||(k==='by'?authorKey(a)===v:k==='shelf'?shelfPass(a,v):k==='subtree'?inFolder(a,v):k==='tags'?tags(a.tags).includes(v):k==='pic'?(v==='yes')===!!a.count:a[k]===v)))
 const compare=new Intl.Collator('zh-CN',{numeric:true})
 arr.sort((a,b)=>(sort==='cover'?(Number(!!b.count)-Number(!!a.count)||b.time-a.time):sort==='name'?0:b[sort]-a[sort])||compare.compare(a.title,b.title))
 const total19=arr.length
 arr=foldWorks(arr,scope)
 visible=arr
 $('heading').innerHTML='<div class="titlebar"><h1 class="cut">'+E((q?'搜索 · ':'')+(tab==='projects'?currentProject().name:cat[tab]))+'</h1><span class="sub">'+total19+' 项</span><div class="push"></div>'+(!landingPage&&arr.length&&!batch?btn('batch','批量整理','list-checks','soft'):'')+(!landingPage&&host&&!q?btn('folder','打开馆内目录','folder-open','plain',host.path):'')+sq('help','circle-help','','使用帮助')+'</div>'
 studioBar(scope)
 if(tab==='projects'&&!arr.length){
 $('gallery').innerHTML='<div class="blank"><h2>'+(scope.length?'没有匹配的项目素材':'项目中暂无可用素材')+'</h2><p>'+(scope.length?'调整搜索或筛选条件。':'打开馆藏素材的「关联项目」，或使用「批量整理」添加。')+'</p>'+btn('tab','浏览全部馆藏','layout-grid','soft','all')+'</div>';icons();return
 }
 if(!landingPage&&tab==='loras' &&!scope.length&&!q){
  $('gallery').innerHTML='<div class="blank"><span class="symbol">'+I('folder-search')+'</span><h2>还没有读到 LoRA 权重</h2><p>没有效果图的模型也会显示。如果电脑里有多套 ComfyUI，请打开实际存放 .safetensors 的文件夹，复制完整路径，在选择文件夹时粘贴到地址栏。</p>'+btn('pick','索引 LoRA 目录','folder-plus','primary','loras')+btn('folders','核对已有路径','folders')+'</div>';icons();return
 }
 const pages=Math.ceil(arr.length/60);page=Math.max(1,Math.min(pages,page))
 if(tab==='edits'&&!scope.length){$('gallery').innerHTML='<div class="blank"><h2>编辑后的作品保存在这里</h2><p>选择图片或视频，另存副本，不覆盖原件。也可在馆藏卡片上右键编辑。</p>'+btn('start202','开始编辑','scissors','primary')+'</div>';icons();return}
 $('gallery').innerHTML=landingPage?landing():!arr.length?'<div class="blank"><span class="symbol">'+I('folder-search')+'</span><h2>'+(filter.shelf?'此分类下暂无匹配内容':q?'没找到相关素材':tab==='fav'?'还没有收藏':'这里暂时没有素材')+'</h2><p>'+(filter.shelf?'可清除筛选后，选择文件并点击批量分类。':q?'换个关键词，或检查目录索引。':tab==='fav'?'点击卡片右上角的心形收藏喜欢的素材。':'添加已有文件夹，或把文件放进馆内目录后刷新。')+'</p>'+(filter.shelf?(btn('reset','清除筛选','x','soft')):btn('folders','目录管理','folders'))+'</div>':'<div class="'+view+(isModel?'':' wide')+'">'+arr.slice((page-1)*60,page*60).map(tile).join('')+'</div>'+(!endless218()&&pages>1?'<div class="pages">'+(page>1?btn('prev','上一页','chevron-left'):'')+page+' / '+pages+(page<pages?btn('next','下一页','chevron-right'):'')+'</div>':'')
 if(arr.length&&!landingPage)mount218(arr,tile)
 icons()
}
const fav=a=>sq('fav','heart',a.id,a.fav?'取消收藏':'收藏','heart '+(a.fav?'love':''))
function badge216(a,i=0){
 const label=a?.levels216?.[i]
 return label?'<span class="grade215" data-level="'+E(label)+'">'+E(label)+' · 已模糊</span>':''
}
function small216(a,i=0){
 return '<img loading="lazy" '+(a?.levels216?.[i]?'class="blur215" ':'')+'src="'+media(a,i)+'">'
}
function tile(a){
 const src=a.count?media(a):['video','audio'].includes(a.type)?media(a,'original'):''
 let cover='<div class="empty">'+I(a.type==='model'?'image-plus':marks[a.type])+'<span>'+(a.type==='model'?'添加效果图':E(a.ext.toUpperCase()))+'</span></div>'+(src?'<img loading="lazy" decoding="async"'+dragAttrs(a,a.count?0:'original')+' src="'+src+'">':'')
 if(a.levels216?.[0])cover=cover.replace('<img ','<img class="blur215" ')+badge216(a)
 let files=a.type==='video'?I('play')+' 视频':a.count>1?I('images')+' '+a.count:size(a.size)
 let meta=decorate(a)||tags(a.tags)[0]||a.base||(a.cat==='loras'?'LoRA':a.type==='model'?cat[a.cat]:a.ext.toUpperCase()||'文件')
 return '<article '+(a.type==='video'?'data-video21 ':'')+'class="tile '+(chosen.has(a.id)?'selected':'')+'" tabindex="0" data-a="'+(batch?'toggleitem':'detail')+'" data-id="'+a.id+'" title="'+E(a.title+' · '+(a.author||'')+' · '+a.name+'.'+a.ext)+'"><div class="cover">'+cover+stackButton(a)+weightMark(a)+(!batch&&['image','video'].includes(a.type)?btn('quick202','编辑','','quick202',a.id):'')+'<div class="overlay">'+files+'</div></div><div class="copyline"><strong class="cut">'+E(a.title)+'</strong><div class="row"><span class="tag cut">'+E(meta)+'</span><span class="cut">'+E(a.author||a.base&&a.base!==meta&&a.base||(a.internal?'馆内':a.sub==='.'?'外部索引':a.sub))+'</span></div></div>'+(view==='list'?'<small>'+E(cat[a.cat])+'</small><small>'+size(a.size)+'</small><small>'+date(a.time)+'</small>':'')+(batch?'<span class="tick">'+(chosen.has(a.id)?'✓':'')+'</span>':fav(a))+'</article>'
}
function openPop(body,which,style=''){
 screen=which
 document.body.appendChild($('toast'));$('toast').hidden=true
 let d=$('dialog');d.innerHTML=sq('close','x','','关闭','close plain')+'<div class="popup '+style+'">'+body+'</div>';if(!d.open)d.showModal();d.scrollTop=0;icons()
}
function close(){batch216=null;
 if(screen==='importing'){cancelImport();return false}
 if(syncRunning&&screen==='matching'){/* close progress window only; job continues */}
 if(checking){api('stop');checking=false}
 if(dirty&&!confirm('你有尚未保存的内容，确定放弃更改？'))return false
 if(record?.type==='model')api('cancelHistory',{id:record.id}).catch(()=>{});stopPreview();const back20=record&&locations20[key20()]?.y;dirty=false;record=null;screen='';document.body.appendChild($('toast'));$('dialog').close();$('dialog').innerHTML='';if(typeof back20==='number'){scrollTo(0,back20);if(flow218)restore218(locations20[key20()]?.anchor218)}return true
}
function choose(){
 const form=[['comfy','library-big','ComfyUI 根目录','同时索引 models、input 和 output，自动识别模型类型'],['models','boxes','模型总目录','选择 models，按 loras、vae 等子目录分类'],['assets','folder','通用素材目录','索引图片、视频、文档和其他任意类型文件'],['workflows','workflow','工作流目录','直接索引已有 JSON 工作流'],['ref_images','images','独立效果图目录','按模型文件名或同名子文件夹自动关联图片，不复制权重'],['ref_notes','notebook','独立介绍目录','按模型文件名或同名子文件夹关联 TXT / MD 说明']]
 openPop('<h2>关联文件夹</h2><p>选择已有文件夹，保留原文件和目录结构。</p><div class="row" style="margin-top:12px">'+btn('openDetect','检测本机 ComfyUI 目录','scan-search','soft')+'</div>'+form.map(([k,i,t,s],j)=>'<button class="item" data-a="pick" data-id="'+k+'"><span class="symbol c'+j+'">'+I(i)+'</span><span class="cut"><strong>'+t+'</strong><small>'+s+'</small></span>'+I('chevron-right')+'</button>').join('')+'<h3 style="margin-top:23px">单独添加一种分类</h3><div class="row"><select id="pickcat">'+state.roots.filter(r=>r.internal).map(r=>'<option value="'+r.cat+'" '+(r.cat===tab?'selected':'')+'>'+cat[r.cat]+'</option>').join('')+'</select>'+btn('pick','选择文件夹','folder-open','primary','custom')+'</div><div class="hint">同一路径被多个目录覆盖时，只显示一次。单独指定的模型分类优先。尽量选择具体目录，避免直接索引整个磁盘。</div>','add')
}
async function folders(){
 const st=studioData(),info=await api('paths20'),past=await api('history201')
 const types=['comfy','models','assets','workflows','output','input','temp','loras','checkpoints','diffusion_models','vae','controlnet','ref_images','ref_notes']
 const label=k=>k==='comfy'?'ComfyUI · 模型 / 输入 / 作品':cat[k]||k
 const mode=r=>r.manual||st.watch==='off'?'手动索引':r.cat==='comfy'?(st.watch==='both'?'监听输入与作品':'监听作品'):r.cat==='output'||r.cat==='input'&&st.watch==='both'||r.cat==='temp'&&(r.preview||r.internal)?'自动监听':'手动索引'
 const row=([r,i])=>'<div class="source"><div class="push" style="min-width:0;overflow-wrap:anywhere"><strong>'+E(label(r.cat))+' · '+r.count+' 项 · '+mode(r)+(r.preview?' · ComfyUI 暂存':'')+'</strong><small style="white-space:normal">'+E(r.path)+'</small>'+(!r.internal?'<details><summary>管理此来源</summary><div class="row wrap" data-root201="'+i+'">'+(['comfy','input','output'].includes(r.cat)||r.preview?'<button data-op="manual">'+(r.manual?'允许监听':'仅手动刷新')+'</button>':'')+(r.cat!=='edits'&&!r.preview?'<select>'+[...new Set([r.cat,...types])].map(k=>'<option value="'+k+'">'+E(label(k))+'</option>').join('')+'</select><button data-op="cat">修改归属</button><button data-op="path">重新指定路径</button>':'')+'<button data-op="remove">取消索引</button></div></details>':'')+'</div>'+sq('folder','folder-open',r.path,'打开目录')+'</div>'
 const sources=state.roots.map((r,i)=>[r,i]).sort(([a],[b])=>Number(b.cat===tab)-Number(a.cat===tab))
 openPop('<h2>目录管理</h2><p>这里只修改馆内关联，不移动、复制或删除原件。关闭监听仍可手动刷新。</p><div class="split"><b>外部来源</b><div class="row">'+btn('openDetect','检测本机目录','scan-search','plain')+'<button id="add201">关联文件夹</button></div></div>'+sources.filter(([r])=>!r.internal).map(row).join('')+
 '<details><summary>自动入馆与分组 · '+E(liveLabel())+'</summary><label>监听范围<select id="watch19"><option value="output">作品及临时预览</option><option value="both">作品、临时预览及输入</option><option value="off">关闭</option></select></label><label><input type="checkbox" id="auto19">连续生成作品分组</label><label><input type="checkbox" id="ai19">自动补建 AI 索引（CPU）</label><button id="apply201">应用设置</button><button id="reset201">重置手动分组</button></details>'+
 '<details '+(['temp','edits'].includes(tab)?'open':'')+'><summary>临时预览与编辑输出</summary><p>ComfyUI 暂存 · '+E(info.temp.join(' · ')||'未设置')+'</p><button id="tDir">选择暂存目录</button><p>编辑作品保存到 · '+E(info.edits)+'</p><button id="edDir">更改输出目录</button></details>'+
 '<details><summary>恢复已解除来源 · '+past.length+'</summary>'+past.map((r,i)=>'<p>'+E(label(r.cat))+' · '+E(r.path)+' <button data-back201="'+i+'">恢复</button></p>').join('')+'<button id="undoHidden">恢复隐藏素材 · '+info.excluded+'</button></details>'+
 (state.errors.length?'<pre>'+E(state.errors.slice(0,15).join('\\n'))+'</pre>':'')+'<details><summary>馆内独立目录</summary>'+btn('root','打开 RoxyData','folder-open','plain')+btn('folder','效果图','images','soft',state.pics)+btn('folder','介绍','notebook','soft',state.notes)+btn('yaml','让 ComfyUI 读取馆内模型','file-code','soft')+sources.filter(([r])=>r.internal).map(row).join('')+'</details>','folders','folders')
 $('add201').onclick=choose
 $('watch19').value=st.watch;$('auto19').checked=st.auto;$('ai19').checked=st.ai
 const update=async q=>{state.studio=await api('studio',q);grid();await folders()}
 $('apply201').onclick=()=>update({mode:'config',watch:$('watch19').value,ai:$('ai19').checked,auto:$('auto19').checked})
 $('reset201').onclick=()=>confirm('清除手动分组和拆分记录？')&&update({mode:'restore'})
 for(const b of $('dialog').querySelectorAll('[data-op],[data-back201]'))b.onclick=async()=>{
 const el=b.closest('[data-root201]'),r=el?state.roots[+el.dataset.root201]:past[+b.dataset.back201],op=b.dataset.op||'restore'
 if(!confirm(b.textContent+'？仅调整索引，保留原文件和资料。\\n'+r.path))return
 await scan('source201',{op,path:r.path,cat:r.cat,next:el?.querySelector('select')?.value});await folders()
 }
 for(const [id,op] of [['tDir','tempRoot20'],['edDir','editRoot20'],['undoHidden','restore20']])$(id).onclick=async()=>{try{const v=await api(op);if(v){state=v;grid();await folders()}}catch(e){alert(e.message)}}
}

function help(){
 openPop('<h2>'+E(cat[tab]||'图书馆')+'</h2><p>'+E(({temp:'临时图会随来源消失。需要保留时，在详情中收录为正式作品。',edits:'点开始编辑，选择馆藏或本地文件。只保存副本，不覆盖原件。',output:'按最新时间浏览，右键可以编辑或关联项目。',loras:'打开卡片查看效果图、底模和触发词。独立效果图和说明目录可在关联文件夹中选择。'})[tab]||'全馆搜索查找所有素材，馆内搜索只筛选当前分馆。')+'</p><p>关联文件夹只连接原目录。导入副本会复制文件。自动入馆监听目录变化。</p><details><summary>模型与索引说明</summary><h3>01　模型留在原处</h3><p>关联文件夹 → 选择 ComfyUI 根目录（里面有 models、input 或 output）。自定义额外目录可按类别单独添加。输入、输出和临时预览都可添加多个位置，子文件夹筛选包含下级目录。点刷新或按 F5 查找新增文件。目录离线时条目暂时隐藏，原路径恢复后可找回资料。</p><h3>02　靠画风找模型</h3><p>已有的同名文件会自动关联。例如 Ink.safetensors，搭配 Ink.png、Ink.preview.jpg、Ink.2.webp、Ink.txt 或 Ink.civitai.info。也会读取部分 SafeTensors 元数据。选中卡片后可以补充多张效果图、设置封面、填写作者、底模、触发词和标签。</p><h3>03　管理你的资料</h3><p>原有同名文件只读取。手动添加的效果图复制到「效果图」，保存的作者介绍写入「介绍」，每个模型有独立子目录。打开目录可手动整理，随后点刷新。顶部全馆搜索，馆内小搜索框仅搜索当前馆并叠加分类筛选；均支持多个关键词，用空格分开。点击爱心收藏，点击大图放大。</p><h3>04　继续创作</h3><p>在生成作品中浏览图像或播放兼容的视频。PNG 详情可提取部分 ComfyUI 工作流信息。不支持预览的文件可点「定位文件」后用原软件打开。馆内模型也能供 ComfyUI 读取。</p><div class="hint">默认离线。LoRA 匹配需联网，按文件哈希核对版本。开启自动补全后，每次扫描结束会处理新 LoRA。备份或升级请保留整个 RoxyData 文件夹。手动移动外部模型会改变索引路径。</div>'+btn('yaml','查看路径配置','file-code','plain'),'help','folders')
}
function yaml(){
 openPop('<h2>让 ComfyUI 读取馆内模型</h2><p>如果模型已经在 ComfyUI 里，关联文件夹即可。这个步骤只适用于你新放进 RoxyData 的模型。</p><pre>'+E(state.yaml)+'</pre><p>将以上内容作为独立段落合并到 ComfyUI 的 extra_model_paths.yaml 后重启 ComfyUI。若文件不存在，可将导出的文件改名后放进 ComfyUI 根目录。已有同名配置请先备份，避免覆盖。移动图书馆后要重新导出路径。</p><div class="row" style="margin-top:18px">'+btn('export','导出新文件','download','primary')+btn('copyYaml','复制配置','copy')+'</div>','yaml')
}
function field(k,t,ph='',x=false){
 let value=E(record.meta[k]||'')
 return '<label>'+E(t)+(x?'<textarea maxlength="65536" id="f_'+k+'" placeholder="'+E(ph)+'">'+value+'</textarea>':'<input maxlength="2048" id="f_'+k+'" value="'+value+'" placeholder="'+E(ph)+'">')+'</label>'
}
let batch216=null
function controls216(a){
 const strip=$('strip'),host=$('rates216')
 if(!host)return
 const file=a.images[at]
 host.hidden=!file||file===a.file&&a.type!=='image'
 if(host.hidden){batch216=null;host.replaceChildren();return}
 if(batch216?.record!==a)batch216=null
 const chosen=batch216?.files
 for(const b of strip.querySelectorAll('[data-a=select]')){
 const selected=!!chosen?.has(a.images[+b.dataset.id])
 b.classList.toggle('marked216',selected)
 if(chosen)b.setAttribute('aria-pressed',String(selected));else b.removeAttribute('aria-pressed')
 }
 const targets=chosen?[...chosen]:[file],site=a.site216?.[at]
 const grades=new Set(targets.map(x=>a.local216?.[a.images.indexOf(x)]||''))
 host.innerHTML='<select id="rate216" aria-label="本地评级" title="本地评级 · 封面按本地和站点中较高等级显示">'+(grades.size!==1?'<option value="mixed" disabled selected>不同评级</option>':'')+['','PG','PG-13','R','X','XXX'].map(x=>'<option value="'+x+'" '+(grades.size===1&&grades.has(x)?'selected':'')+'>'+((a.type==='image'&&file===a.file&&!chosen?'原图':'本地')+' · '+(x||'未评级'))+'</option>').join('')+'</select><div>'+(a.images.length>1?'<button id="multi216" type="button">'+(chosen?'完成 '+chosen.size:'多选')+'</button>':'')+(site&&!chosen?'<small>站点 '+E(site)+'</small>':'')+'</div>'
 const pick=$('rate216'),multi=$('multi216')
 if(multi)multi.onclick=()=>{batch216=chosen?null:{record:a,files:new Set([file])};controls216(a)}
 pick.disabled=!targets.length
 pick.onchange=async()=>{
 pick.disabled=true
 try{
 const result=await api('rate216',{id:a.id,files:targets,grade:pick.value})
 if(record!==a){
 const b=state.items.find(x=>x.id===a.id)
 if(b){b.levels216=result.levels216;grid()}
 return
 }
 Object.assign(a,result);batch216=null;syncTile();controls216(a);toast('已更新 '+targets.length+' 张图片的本地评级')
 }catch(e){if(record===a)controls216(a);fail(e)}
 }
}
function preview(){
 stopPreview()
 const a=record
 let source=at===-1?'<'+a.type+' controls preload="metadata" src="'+media(a,'original',true)+'"></'+a.type+'>':a.images.length?'<img data-a="zoom"'+dragAttrs(a,at)+' src="'+media(a,at,true)+'">':'<div class="empty">'+I(marks[a.type])+'<span>'+(a.type==='model'?'暂无效果图':'暂不支持直接预览')+'</span>'+btn('pics','添加效果图','image-plus','soft')+'</div>'
 const video=['video','audio'].includes(a.type)
 $('visual').innerHTML=source
 $('strip').innerHTML=(video?'<button data-a="select" data-id="-1" class="'+(at===-1?'active':'')+'">'+I('play')+'</button>':'')+a.images.map((img,i)=>'<button title="'+E(img)+'" data-a="select" data-id="'+i+'" class="'+(at===i?'active':'')+'"><img loading="lazy"'+dragAttrs(a,i)+' src="'+media(a,i)+'"></button>').join('')
 controls216(a)
 $('strip').querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'})
 $('vbar').innerHTML=mediaTools(a)+(a.type==='image'?btn('compareWork',pinnedWork&&pinnedWork.id!==a.id?'与 A 对比':'设为对比 A','columns-2','soft'):a.type==='model'?btn('history','关联作品','images','soft'):'')+(at>=0&&a.images.length&&a.ai?.[at]?btn('similarImage','找相似','scan-search','soft'):'')+ (a.images.length||at===-1?btn('pics','添加效果图','image-plus'):'')+btn('picsdir','效果图目录','folder-open','plain')+(at>=0&&a.meta.cover!==a.images[at]&&a.images.length>1?btn('cover','设为封面','check-circle-2','soft'):'')+'<small>'+(at===-1?'原文件':a.images.length?(at+1)+' / '+a.images.length:'')+'</small>'
 icons()
}
async function detail(id){
 if(!$('dialog').open)remember20()
 record=await api('detail',{id})
 let a=record
 screen='detail';at=['video','audio'].includes(a.type)?-1:0;dirty=false
 document.body.appendChild($('toast'));$('toast').hidden=true
 $('dialog').innerHTML='<div class="detail"><div class="viewer"><div class="visual" id="visual"></div><div class="line216"><div class="strip" id="strip"></div><div id="rates216" hidden></div></div><div id="vbar" class="row wrap"></div></div><div class="form"><div class="row"><span class="tag">'+E(cat[a.cat])+'</span><small>'+E(a.ext.toUpperCase())+'　·　'+size(a.size)+'</small><div class="push"></div>'+fav(a)+sq('close','x','','关闭')+'</div>'+(a.type==='model'?'<div id="summary202">'+(a.cat==='loras'?summary202(a):type21(a))+'</div>':'<h2>'+E(a.name)+'</h2><div class="path">'+E(a.file)+'</div>')+'<div class="row wrap shortcuts">'+btn('show','定位文件','folder-open')+btn('dPick','关联项目','folder-plus','soft',a.id)+(['image','video'].includes(a.type)?btn('editor20','编辑副本','scissors','soft'):'')+(a.cat==='temp'&&a.type==='image'?btn('collect20','收录为正式作品','','primary'):'')+(a.ext==='png'?btn('png','生成信息','workflow','soft'):'')+'</div><details class="more19"><summary>更多操作</summary><div class="row wrap">'+btn('path','复制路径','copy')+btn('notesdir','介绍目录','notebook')+(a.ext==='png'?btn('clean','去元数据另存','','soft')+btn('exportWorkflow','导出工作流 .json','download','soft'):'')+'</div></details>'+(a.origin?'<div class="hint">编辑副本 · 来源 '+E(a.origin.original)+(a.origin.raw?btn('origin20','导出来源记录'):'')+'</div>':'')+'<div id="png"></div><div class="row">'+field('title','显示名称',a.name)+field('author','作者','作者或来源团队')+'</div>'+repoDetail21(a)+cloudDetail(a)+classifyFields(a)+field('tags','风格 / 标签','水彩，厚涂，角色设计')+(a.type==='model'?'<div class="row">'+field('base','适配底模','例如 Anima、SDXL')+field('trigger','触发词','多个词用逗号分隔')+'</div>':'')+field('desc','作者介绍与使用说明','粘贴作者简介、推荐权重、用法或自己的记录…',true)+((a.supplementalNotes||[]).length?'<details><summary>独立补充说明</summary><div class="evidence">'+a.supplementalNotes.map(E).join('<br><br>')+'</div></details>':'')+(a.referenceAmbiguous?'<p class="hint">存在同名模型，独立效果图不自动关联；可以在详情页手动添加。</p>':'')+field('url','来源链接','粘贴原作者主页或下载页地址')+'<div class="row wrap shortcuts">'+ (a.cat==='loras'?'':btn('copyName','复制文件名','copy')+(a.type==='model'?btn('copyTrigger','复制触发词','copy'):''))+btn('copyUrl','复制链接','link')+'</div><div class="bottom split"><small id="info">'+(a.docs?.length?'已识别 '+a.docs.length+' 个本地说明文件':'资料保存在馆内，不修改原件')+'</small>'+btn('save','保存资料','check','primary')+'</div></div></div>'
 $('dialog').showModal();preview()
}
function syncTile(){
 const a=record,m=a.meta,b=state.items.find(b=>b.id===a.id)
 searchText.delete(b);Object.assign(b,{levels216:a.levels216,groups:a.groups,explicit:a.explicit,title:m.title||a.name,author:m.author,trigger:m.trigger,base:m.base,tags:m.tags,count:a.images.length,ver:++tick})
 record.ver=b.ver;grid()
}
async function save(){
 let a=record,meta={...a.meta}
 for(let k of ['title','base','trigger','tags','author','desc','url'])if($('f_'+k))meta[k]=$('f_'+k).value
 const data=await api('save',{id:a.id,meta})
 if(a!==record)return
 let showing=a.images[at]
 record=data
 if(a.png)record.png=a.png
 if(placementDirty)await placeItems([record.id],'replace')
 else{$('checks').innerHTML=checks(record.groups)}
 if(showing)at=Math.max(0,record.images.indexOf(showing))
 if($('summary202'))$('summary202').innerHTML=record.cat==='loras'?summary202(record):type21(record);dirty=false;$('info').innerText='已保存到 RoxyData';syncTile();preview();toast('资料已保存')
}
async function scan(op='scan',q={}){
 if(busy||syncRunning)return
 let rescanned=false
 busy=true;$('refresh').classList.add('spin');$('refresh').disabled=op!=='scan'
 if(op==='scan'){$('refresh').dataset.a='stopScan';$('refresh').querySelector('span').textContent='停止'}
 $('status').innerText='正在读取目录…'
 try{
  let data=await api(op,q)
  if(data){
   state=data;rescanned=true
   if(op==='add'||op==='connect'){
    endBatch()
    close()
    let k=q.cat
    tab=['ref_images','ref_notes'].includes(k)?'loras':['models','comfy'].includes(k)?(data.items.some(a=>a.cat==='loras')?'loras':'all'):more.includes(k)?'more':k
    localStorage.tab=tab;filter={};clearSearch()
   }
   if(op==='remove'){endBatch();folders()}
   if(op!=='scan'||data.errors.length)toast(data.items.length+' 项已收录'+(data.errors.length?'，部分路径不可用，请查看目录管理':''))
  }
 }finally{busy=false;$('refresh').dataset.a='scan';$('refresh').querySelector('span').textContent='刷新';$('refresh').disabled=false;$('refresh').classList.remove('spin');grid(op!=='scan')}
 if(rescanned&&op!=='remove'&&state.syncPrefs?.auto&&state.items.some(a=>a.cat==='loras'&&a.cloudStatus==='new'))setTimeout(()=>{if(!busy&&!syncRunning&&!$('dialog').open)startCloud('new',state.syncPrefs.count,[]).catch(fail)},200)
}
async function act(action,id,el){
 if(busy&&['cloud','groups','batch','openDetect','connect','pick','remove','scan','detail','fav'].includes(action))return toast('索引完成后再操作')
 if(/^d[A-Z]/.test(action))return deskAction(action,id)
 switch(action){
 case 'cloud':case 'goCloud':case 'cloudSave':case 'cloudStop':case 'cloudBackground':case 'cloudAgain':case 'openAuthor':case 'singleMatch':case 'cloudClose':case 'copyCloud':case 'retryCloud':case 'cloudSelect':return cloudAct(action,id)
 default:return orgAction(action,id,el)
 case 'rateBatch217':return rateBatch217()
 case 'tab':remember20();if(id==='projects'&&el)projectId=localStorage.project19='';endBatch();tab=localStorage.tab=id;recall20();break
 case 'chip':{let [k,x]=id.split('|');filter[k]=x;grid(true);break}
 case 'fit202':localStorage.fit202=localStorage.fit202==='fill'?'contain':'fill';grid();break
 case 'start202':start202();break
 case 'quick202':await openEdit20(state.items.find(x=>x.id===id));break
 case 'view':{const a=anchor218();view=localStorage.view=id;grid();restore218(a);break}
 case 'reset':filter={};grid(true);break
 case 'prev':case 'next':page+=action==='prev'?-1:1;grid();scrollTo(0,0);break
 case 'stopScan':await api('cancelScan');break
 case 'scan':await scan();toast('索引已刷新 · '+state.items.length+' 项');break
 case 'add':await folders();break
 case 'pickImport':return pickImport()
 case 'doImport':return doImport()
 case 'cancelImport':return cancelImport()
 case 'pick':await scan('add',{cat:id==='custom'?$('pickcat').value:id});break
 case 'remove':if(confirm('移除这个索引？源文件、效果图和资料全部保留。'))await scan('remove',{path:state.roots[+id].path,cat:state.roots[+id].cat});break
 case 'root':case 'folder':await api('folder',{path:action==='root'?state.dir:id});break
 case 'dupes':openPop('<h2>模型查重</h2><p>先按大小筛选，再逐个读取可能重复的模型并比对 SHA-256。即使改过文件名，也能查出内容完全相同的文件。</p><div class="hint">只读取已索引的模型，不会删除或移动文件。大模型较多时会占用一段时间的磁盘带宽，建议在出图任务结束后运行。</div><div style="margin-top:18px">'+btn('check','开始查重','scan','primary')+'</div>','dupes');break
 case 'check':await checkModels();break
 case 'locate':await api('show',{id});break
 case 'folders':folders();break
 case 'help':help();break
 case 'yaml':yaml();break
 case 'export':if(await api('yaml'))toast('配置已导出');break
 case 'close':close();break
 case 'fav':{
 let love=await api('fav',{id});state.items.find(a=>a.id===id).fav=love
 if(record){record.fav=love;el.classList.toggle('love',love);el.title=love?'取消收藏':'收藏'}
 grid();break}
 case 'detail':await detail(id);break
 case 'zoomSource':showZoom20(media(record,'original',true));break
 case 'editor20':if(dirty)return toast('请先保存资料');await openEdit20(record);break
 case 'collect20':await collect20(record);break
 case 'origin20':await api('origin20',{id:record.id});break
 case 'folders20':await folders();break
 case 'openMedia':await api('openMedia',{id:record.id});break
 case 'decodeMedia':await compatible();break
 case 'stopMedia':stopPreview();$('visual').replaceChildren();$('seekBar').replaceChildren();$('playStatus').textContent='已停止';break
 case 'select':{
 const i=Number(id),file=record.images[i]
 if(batch216?.record===record&&file){
 const set=batch216.files;set.has(file)?set.delete(file):set.add(file);controls216(record);break
 }
 at=i;preview();break}
 case 'similarImage':{let id=record.id,slot=at;if(close())openVision({mode:'image',id,slot});break}
 case 'zoom':showZoom20(media(record,at,true));break
 case 'unzoom':$('zoom').close();break
 case 'show':await api('show',{id:record.id});break
 case 'notesdir':case 'picsdir':await api('subdir',{id:record.id,notes:action==='notesdir'});break
 case 'pics':{
 let r=await api('pics',{id:record.id})
 if(r&&record){let first=r.images.findIndex(x=>!record.images.includes(x));at=Math.max(0,first);let old=record.meta.cover,png=record.png;record=r;if(png)record.png=png;if(old)record.meta.cover=old;syncTile();preview();toast(first===-1?'相同的效果图已存在':'已添加到馆内效果图目录')}
 break}
 case 'cover':record.meta.cover=record.images[at];await save();break
 case 'save':await save();break
 case 'clean':if(confirm('另存一张去掉工作流、提示词、文本和 EXIF 的 PNG。保留像素及色彩配置。原图不变，画面中的水印或隐私仍然可见。')&&await api('clean',{id:record.id}))toast('分享副本已保存');break
 case 'compareWork':await compareWork(record);break
 case 'linked':if(close())await detail(id);break
 case 'stopHistory':await api('cancelHistory',{id:record.id});$('png').innerHTML='';break
 case 'history':{
 const a=record
 $('png').innerHTML='正在核对 PNG…'+btn('stopHistory','停止')
 const result=await api('history',{id:a.id})
 if(record!==a||!result)return
 let offset=0
 const more=()=>{
 const chunk=result.items.slice(offset,offset+40);offset+=chunk.length
 $('png').insertAdjacentHTML('beforeend',chunk.map(x=>btn('linked',x.name,'','soft',x.id)).join(''))
 if(offset<result.items.length){const next=document.createElement('button');next.textContent='更多作品';next.onclick=()=>{next.remove();more()};$('png').append(next)}
 }
 $('png').innerText='按唯一模型路径关联 '+result.items.length+' 张，未核验哈希。排除不确定分支。读取失败 '+result.failed+' 张。'
 more();break}
 case 'png':{
 if($('png').innerHTML){$('png').innerHTML='';break}
 let a=record,data=await api('png',{id:a.id});if(a!==record)return
 renderGeneration(data);icons();break}
 case 'exportWorkflow':if(await api('exportWorkflow',{id:record.id}))toast('工作流已导出，可直接拖入 ComfyUI');break
 case 'path':case 'copyName':case 'copyTrigger':case 'copyUrl':case 'copyPNG':case 'copyYaml':{
 let text=action==='copyYaml'?state.yaml:action==='copyPNG'?record.png?.[id]:action==='path'?record.file:action==='copyName'?record.file.split(/[\\/]/).pop():action==='copyTrigger'?($('f_trigger').value||record.cloud?.fields?.trigger):$('f_url').value
 if(!text)return toast('暂无内容')
 await api('copy',{text});toast('已复制');break}
 }
}
function renderGeneration(data){
 record.png=Object.create(null)
 let serial=0
 const row=(label,value,source='',raw=false)=>{
  const key='meta-'+(++serial);record.png[key]=String(value)
  return '<div class="gen-row"><div class="split"><strong>'+E(label)+'</strong>'+btn('copyPNG','复制','copy','plain',key)+'</div>'+(source?'<small class="gen-source">'+E(source)+'</small>':'')+'<div class="'+(raw?'raw':'gen-text')+'">'+E(String(value).slice(0,12000))+(String(value).length>12000?'…可复制全文':'')+'</div></div>'
 }
 const sections=(data.sections||[]).map(s=>'<div class="gen-section"><h3>'+E(s.title)+'</h3>'+s.rows.map(x=>row(x.label,x.value,x.source)+(x.status?'<small>'+E(x.status)+'</small>':'')+(x.target?btn('linked','打开馆藏卡片','','soft',x.target):'')).join('')+'</div>').join('')
 const raw=Object.entries(data.raw||{}).map(([k,v])=>row(k,v,'',true)).join('')
 $('png').innerHTML='<div class="generation">'+(data.raw?.workflow?'<div class="row wrap">'+btn('exportWorkflow','导出工作流 .json','download','soft')+'</div>':'')+(data.rows||[]).map(x=>row(x.label,x.value,x.source)).join('')+sections+(data.warnings||[]).map(w=>'<div class="hint">'+E(w)+'</div>').join('')+(raw?'<details class="gen-raw"><summary>原始工作流与元数据（JSON，可复制全文）</summary>'+raw+'</details>':'')+'</div>'
}
const fail=e=>toast(e.message||'操作失败，请重试',5200)
document.addEventListener('click',e=>{
 let el=e.target.closest('[data-a]')
 if(el)act(el.dataset.a,el.dataset.id,el).catch(fail)
})
$('search').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{if(tab!=='all'){remember20();locations20[key20()].search='';endBatch();tab=localStorage.tab='all';filter={};$('scope-search').value='';expanded=false}grid(true)},140)}
$('scope-search').oninput=()=>{clearTimeout(scopeTimer);scopeTimer=setTimeout(()=>grid(true),140)}
$('tools').onchange=e=>{if(e.target.tagName!=='SELECT')return;if(e.target.id==='size202')localStorage.size202=e.target.value;else if(e.target.id==='sort')sort=localStorage['sort202'+tab]=e.target.value;else filter[e.target.dataset.filter]=e.target.value;grid(true)}
$('dialog').oninput=e=>{if(!record||e.target.id==='rate216'||e.target.id==='newGroup')return;dirty=true;$('info').innerText='有未保存的修改'}
$('dialog').oncancel=e=>{e.preventDefault();close()}
$('dialog').onclick=e=>{if(e.target===$('dialog'))close()}
document.addEventListener('keydown',e=>{
 if(editor20.open||desk.open||$('vision').open&&!$('dialog').open)return
 if($('zoom').open||document.querySelector('.workbench[open]'))return
 if($('dialog').open){
  if(record&&e.ctrlKey&&e.key.toLowerCase()==='s'){e.preventDefault();save().catch(fail)}
  if(record&&!['INPUT','TEXTAREA'].includes(e.target.tagName)&&['ArrowLeft','ArrowRight'].includes(e.key)){
   let lo=['video','audio'].includes(record.type)?-1:0
   if(record.images.length){at+=e.key==='ArrowRight'?1:-1;if(at<lo)at=record.images.length-1;if(at>=record.images.length)at=lo;preview()}
  }
  return
 }
 if(e.ctrlKey&&e.key.toLowerCase()==='k'){e.preventDefault();let field=tab==='all'||$('scopebar').hidden?$('search'):$('scope-search');field.focus();field.select()}
 if(e.key==='F5'){e.preventDefault();act('scan').catch(fail)}
 if(e.key==='Enter'&&e.target.classList.contains('tile'))e.target.click()
})
document.addEventListener('error',e=>{
 const n=e.target
 if(n.tagName==='IMG'&&n.closest('.cover'))n.remove()
 else if(n.matches?.('video,audio')&&n.closest('.visual')&&!n.dataset.converted&&n.hasAttribute('src'))compatible()
 else if(n.closest?.('.visual'))n.outerHTML='<div class="hint">预览不可用，可能是编码不支持、文件损坏或已移动。可定位原件或用默认程序打开。</div>'
},true)
window.library.progress(n=>{if($('status'))$('status').innerText='已发现 '+n+' 项…'})
async function init(){
 state=await api('state')
 grid()
 if(state.roots.some(r=>!r.internal))$('gallery').innerHTML='<div class="blank">正在读取本地素材…</div>'
 await scan()
 if(locations20[key20()])recall20()
}
async function checkModels(){
 checking=true
 openPop('<h2>正在比对模型</h2><p class="cut" id="checking">准备读取同样大小的文件…</p><progress id="percent" style="width:100%;margin:16px 0" max="100"></progress>'+btn('close','停止查重','square'),'checking')
 let data
 try{data=await api('check')}finally{checking=false}
 if(!data||screen!=='checking')return
 let {same,failed}=data
 openPop('<h2>'+(same.length?'发现 '+same.length+' 组相同模型':'没有发现相同的模型')+'</h2><p>已完成文件内容比对。'+(failed?'有 '+failed+' 个候选文件发生变化或读取失败，已跳过。':'')+'</p>'+same.map((g,i)=>'<h3>第 '+(i+1)+' 组 · 每个 '+size(g[0].size)+'</h3>'+g.map(x=>'<div class="source"><small class="push">'+E(x.file)+'</small>'+btn('locate','定位','folder-open','plain',x.id)+'</div>').join('')).join('')+'<div class="hint">仅列出相同内容的索引路径，可能包括硬链接。处理前请核对工作流引用，图书馆没有删除任何文件。</div>','dupes','folders')
}
window.library.check?.(x=>{if($('percent')){$('percent').value=x.done/x.total*100;$('checking').innerText=size(x.done)+' / '+size(x.total)+' · '+x.name}})

let pinnedWork
async function compareWork(b){
 if(!pinnedWork||pinnedWork.id===b.id){pinnedWork=b;toast('已设为 A · 打开另一张图片，点「与 A 对比」');return}
 const a=pinnedWork
 const data=await Promise.all([a,b].map(x=>api('png',{id:x.id}).catch(()=>null)))
 if(record!==b)return
 const d=document.createElement('dialog')
 d.className='workbench'
 const rows=data.map(x=>{
 let map=new Map();if(x?.warnings?.length)map.set('解析提示',x.warnings.join('\n'))
 for(const [i,s] of (x?.sections||[]).entries())for(const r of [{label:'阶段',value:s.title},...(s.rows||[])]){
 const k=(i+1)+' · '+r.label
 map.set(k,[map.get(k),r.value].filter(v=>v!=null).join('\n'))
 }
 return map
 })
 const keys=new Set([...rows[0].keys(),...rows[1].keys()])
 d.innerHTML='<header><b>作品对比台</b><button id="mode">滑动对比</button><input aria-label="滑动分界" id="split" type="range" value="50" hidden>同步缩放<input id="scale" type="range" min="100" max="500" value="100"><button id="resetA">清除 A</button><button id="end">关闭</button></header><section>'+[a,b].map(x=>'<div><img draggable="false" src="'+media(x,'original',true)+'"></div>').join('')+'</section><table><thead><tr><th>参数 / 高亮差异</th>'+[a,b].map((x,i)=>'<th>'+('AB'[i])+' · '+E(x.title)+' <small></small></th>').join('')+'</tr></thead><tbody>'+[...keys].map(k=>'<tr class="'+(rows[0].get(k)!==rows[1].get(k)?'diff':'')+'"><th>'+E(k)+'</th>'+rows.map(m=>'<td>'+E(m.get(k)??'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+(!keys.size?'未读取到生成参数，可继续对比图像。':'')
 document.body.append(d);d.showModal()
 const el=id=>d.querySelector('#'+id),stage=d.querySelector('section'),imgs=[...stage.querySelectorAll('img')]
 imgs.forEach((im,i)=>{const label=d.querySelectorAll('small')[i];im.onload=()=>label.textContent=im.naturalWidth+' × '+im.naturalHeight;im.onerror=()=>label.textContent='无法读取图片'})
 let x=0,y=0
 function draw(){
 const z=el('scale').value/100
 x=Math.max(-.5*(z-1),Math.min(.5*(z-1),x));y=Math.max(-.5*(z-1),Math.min(.5*(z-1),y))
 for(const im of imgs)im.style.transform='translate('+100*x+'%,'+100*y+'%) scale('+z+')'
 }
 stage.onpointerdown=e=>stage.setPointerCapture(e.pointerId)
 stage.onpointermove=e=>{if(stage.hasPointerCapture(e.pointerId)){x+=e.movementX/imgs[0].clientWidth;y+=e.movementY/imgs[0].clientHeight;draw()}}
 el('scale').oninput=draw
 el('split').oninput=()=>stage.style.setProperty('--split',el('split').value+'%')
 el('mode').onclick=()=>{let on=stage.classList.toggle('wipe');el('split').hidden=!on;el('mode').textContent=on?'并排对比':'滑动对比'}
 el('end').onclick=()=>d.close()
 el('resetA').onclick=()=>{pinnedWork=null;d.close();preview()}
 d.onclose=()=>d.remove()
}

let playbackSerial=0
function stopPreview(){
 playbackSerial++
 if(document.querySelector('#playStatus'))api('stopMedia').catch(()=>{})
 for(const el of document.querySelectorAll('#visual video,#visual audio')){el.pause();el.removeAttribute('src');el.load()}
}
function mediaTools(a){
 if(!['audio','image','video'].includes(a.type))return ''
 const av=at===-1
 return '<div class="media-options"><span class="tag"'+dragAttrs(a,'original')+'>拖出原件</span>'+(a.type==='image'?btn('zoomSource',a.derived?'放大预览':'查看原图','','soft'):'')+btn('openMedia','默认程序打开','','soft')+(av?btn('decodeMedia','兼容播放','','soft')+btn('stopMedia','停止','','plain')+'<span id="playStatus">原生播放</span><div id="seekBar"></div>':a.derived?'<small>派生静态预览 · 首帧或合成图，色彩与位深可能不同</small>':'')+(a.type==='image'?'<small>'+(a.ai?.[at]?'AI 可尝试索引 · 动图取首帧':'此格式不参与 AI 搜图')+'</small>':'')+'</div>'
}
async function compatible(offset=0){
 const a=record,status=$('playStatus')
 if(!a||!status)return
 const token=++playbackSerial
 const old=$('visual').querySelector('video,audio')
 const volume=old?.volume??1,muted=old?.muted??false
 old?.pause()
 $('visual').replaceChildren()
 status.textContent='正在本地解码…'
 try{
 await api('stopMedia')
 if(token!==playbackSerial)return
 const r=await api('convertMedia',{id:a.id,start:offset})
 if(token!==playbackSerial||record!==a)return
 const player=document.createElement(a.type)
 player.controls=true;player.volume=volume;player.muted=muted
 player.dataset.converted='yes'
 player.src='roxy://derived/'+a.id+'/'+r.key
 $('visual').replaceChildren(player)
 const time=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0')
 status.textContent=(r.reused?'缓存':'兼容')+' · '+time(r.offset)+' 起，每段最多 20 秒'+(r.duration?' / 全长 '+time(r.duration):'')
 const bar=$('seekBar')
 bar.replaceChildren()
 if(r.duration>20||!r.duration){
 const input=document.createElement('input')
 input.type=r.duration?'range':'number';input.min=0;input.max=Math.ceil(r.duration||604800)-1;input.value=r.offset;input.title='全片定位（秒）'
 const label=document.createElement('span')
 input.oninput=()=>label.textContent=time(+input.value);input.oninput()
 input.onchange=()=>compatible(+input.value)
 bar.append('定位 ',input,label)
 if(!r.duration||r.offset+20<r.duration){
 const next=document.createElement('button');next.textContent='下一段';next.onclick=()=>compatible(r.offset+20);bar.append(next)
 }
 }
 }catch(e){if(token===playbackSerial)status.textContent=e.message+' · 可用默认程序打开'}
}


let projectId=localStorage.project19||'',flat=localStorage.flat19==='1',stackMap=new Map(),openedStacks=new Set(),liveTimer,liveDirty=false
cat.edits='编辑区';cat.projects='创作项目'
const studioData=()=>state.studio||{projects:[],stacks:[],exclude:[]}
const currentProject=()=>studioData().projects.find(x=>x.id===projectId)
const desk=document.createElement('dialog')
desk.className='desk19';document.body.append(desk)
function deskShow(html){
 desk.innerHTML='<div class="row"><b>Roxy · 创作空间</b><div class="push"></div>'+sq('dClose','x','','关闭')+'</div>'+html
 if(!desk.open)desk.showModal();desk.scrollTop=0
 icons()
}
function liveLabel(){
 const l=state.live||{}
 return l.mode==='off'?'自动入馆已关':l.offline?'目录重连中':l.missed?'有文件待刷新':l.pending?'等待写入 · '+l.pending:'自动入馆 · '+(l.active||0)+' 处'
}
function drawLive(){
 if($('liveText'))$('liveText').textContent=liveLabel()
}
function queueGrid(){
 liveDirty=true
 if(liveTimer)return
 liveTimer=setTimeout(()=>{
 liveTimer=null
 if(busy||batch||desk.open||$('dialog').open||$('vision').open||document.activeElement?.matches('select'))return queueGrid()
 if(liveDirty){liveDirty=false;grid()}
 },550)
}
window.library.updates19(({kind,value})=>{
 if(kind==='status'){state.live=value;drawLive();return}
 if(kind==='marks'){
 const m=new Map(value)
 for(const a of state.items)if(m.has(a.id))a.burst=m.get(a.id)
 if(tab==='output'&&!flat)queueGrid()
 }else{
 const m=new Map(state.items.map(x=>[x.id,x]))
 value.remove.forEach(id=>m.delete(id))
 value.add.forEach(x=>m.set(x.id,{...x,ver:++tick}))
 state.items=[...m.values()];queueGrid()
 }
})
function projectScope(){
 const ids=new Set(currentProject()?.ids)
 return state.items.filter(x=>ids.has(x.id))
}
function projectHome(){
 const map=new Map(state.items.map(a=>[a.id,a]))
 $('scopebar').hidden=true;$('shelves').innerHTML='';$('tools').innerHTML='<div class="views214">'+switches217()+'</div>';$('tools')._options19=null
 $('heading').innerHTML='<div class="titlebar"><h1>创作项目</h1><div class="push"></div>'+btn('dNew','新建项目','plus','primary')+'</div>'
 $('gallery').innerHTML=studioData().projects.length?'<div class="grid wide">'+studioData().projects.map(pr=>{
 const a=map.get(pr.cover)||pr.ids.map(id=>map.get(id)).find(a=>a?.count)
 const count=pr.ids.filter(id=>map.has(id)).length
 return '<article class="tile" tabindex="0" data-a="dEnter" data-id="'+pr.id+'"><div class="cover">'+(a?small216(a)+badge216(a):'<div class="empty">'+I('folder')+'</div>')+'</div><div class="copyline"><strong class="cut">'+E(pr.name)+'</strong><div class="cut">'+count+' 项 · '+E(pr.desc||'暂无描述')+'</div></div></article>'
 }).join('')+'</div>':'<div class="blank"><h2>把同一创作的素材放在一起</h2><p>在详情或批量整理中添加图片、音视频、模型和工作流。一个素材可以属于多个项目，原文件保持在原处。</p></div>'
 icons()
}
function foldWorks(arr,scope){
 stackMap.clear()
 if(tab!=='output'||flat||view==='list'||batch)return arr
 const all=new Map(scope.map(x=>[x.id,x])),blocked=new Set(studioData().exclude),groups=[],visibleIds=new Set(arr.map(x=>x.id))
 for(const group of studioData().stacks){
 group.ids.forEach(id=>blocked.add(id))
 groups.push({...group,manual:true})
 }
 if(studioData().auto){
 const latest=new Map()
 for(const a of scope.slice().sort((a,b)=>a.time-b.time)){
 if(a.type!=='image')continue
 const folder=a.source+'|'+a.sub
 if(!a.burst||blocked.has(a.id)){latest.delete(folder);continue}
 let group=latest.get(folder)
 if(!group||group.sig!==a.burst||a.time-group.end>150000||group.ids.length>=80){
 group={id:a.id,sig:a.burst,ids:[],start:a.time};latest.set(folder,group);groups.push(group)
 }
 group.ids.push(a.id);group.end=a.time
 }
 }
 const hide=new Set()
 for(const group of groups){
 if(group.ids.length<2)continue
 const ids=group.ids.filter(id=>visibleIds.has(id))
 if(ids.length<2)continue
 const cover=ids.includes(group.cover)?group.cover:ids[0]
 const open=openedStacks.has(group.id)
 stackMap.set(cover,{...group,open,shown:ids,all:group.ids.filter(id=>all.has(id))})
 if(!open)for(const id of ids)if(id!==cover)hide.add(id)
 }
 return arr.filter(a=>!hide.has(a.id))
}
function stackButton(a){
 const s=stackMap.get(a.id)
 return s?btn('dExpand',(s.manual?'手动':'同参数')+' · '+s.shown.length+' 张',s.open?'chevron-up':'layers','stack19',a.id,'展开或折叠')+btn('dStack','管理','','stackEdit19',a.id):''
}
function studioBar(scope){
 let html=''
 if(tab==='projects'){
 const pr=currentProject(),missing=pr.ids.length-scope.length
 html=btn('dHome','所有项目','arrow-left','plain')+btn('dEdit','编辑项目','pencil','soft')+'<span class="cut" title="'+E(pr.desc)+'">'+E(pr.desc||'在素材详情或批量整理中添加关联')+'</span>'+(missing?'<small>暂不可用 '+missing+' 项 · 保留关联</small>':'')
 }
 if(tab==='output')html=(view==='grid'&&!batch?btn('dFlat',flat?'折叠作品组':'逐张显示',flat?'layers':'layout-grid','soft'):'')+btn('folders','目录管理','folder-cog','plain')
 if(html)$('heading').insertAdjacentHTML('beforeend','<div class="deskBar">'+html+'</div>')
}
let targetIds=[],editId=''
function projectEditor(pr){
 editId=pr?.id||''
 deskShow('<h2>'+(pr?'编辑项目':'新建项目')+'</h2><label>项目名称<input id="prName" placeholder="例如，插画练习" maxlength="70" value="'+E(pr?.name||'')+'"></label><label>描述<textarea id="prDesc" maxlength="2000">'+E(pr?.desc||'')+'</textarea></label><div class="row">'+(pr?btn('dDelete','删除项目','','plain'):'')+'<div class="push"></div>'+btn('dSave','保存项目','','primary')+'</div>')
 $('prName').focus()
}
function projectPicker(ids){
 targetIds=ids
 deskShow('<h2>关联项目 · '+ids.length+' 项</h2><p>只改变关联，不移动或删除文件。</p>'+studioData().projects.map(pr=>{
 const set=new Set(pr.ids),n=ids.filter(id=>set.has(id)).length
 return '<div class="row prRow"><b class="cut">'+E(pr.name)+'</b><div class="push"></div>'+(n?btn('dRemove','移出 '+n+' 项','','plain',pr.id):'')+(n<ids.length?btn('dAdd','加入','','soft',pr.id):'')+(ids.length===1&&n&&state.items.find(x=>x.id===ids[0])?.count?btn('dCover',pr.cover===ids[0]?'当前封面':'设为封面','','soft',pr.id):'')+'</div>'
 }).join('')+btn('dCreate','新建并加入','plus','primary'))
}
async function changeDesk(q){
 state.studio=await api('studio',q);desk.close();grid()
}
async function deskAction(action,id){
 const st=studioData()
 switch(action){
 case 'dHome':case 'dEnter':remember20();projectId=localStorage.project19=id||'';tab=localStorage.tab='projects';endBatch();recall20();return
 case 'dClose':desk.close();break
 case 'dNew':targetIds=[];projectEditor();break
 case 'dEdit':targetIds=[];projectEditor(currentProject());break
 case 'dCreate':projectEditor();break
 case 'dSave':if(!$('prName').value.trim()){$('prName').focus();$('prName').placeholder='请填写项目名称';return}await changeDesk({mode:'edit',id:editId,ids:targetIds,name:$('prName').value,desc:$('prDesc').value});toast('项目已保存');break
 case 'dDelete':if(confirm('删除此项目及关联？所有馆藏素材、文件和分类都会保留。'))await changeDesk({mode:'delete',id:editId});break
 case 'dPick':if(!id&&!chosen.size)return toast('请先选择素材');projectPicker(id?[id]:[...chosen]);break
 case 'dAdd':case 'dRemove':case 'dCover':
 await changeDesk({mode:action.slice(1).toLowerCase(),id,ids:targetIds})
 if(batch&&tab==='projects'){endBatch();grid()}
 toast(action==='dRemove'?'已移出项目，原件保留':'项目已更新');break
 case 'dFlat':flat=!flat;localStorage.flat19=flat?'1':'0';grid(true);break
 case 'dExpand':{const s=stackMap.get(id);if(s.open)openedStacks.delete(s.id);else openedStacks.add(s.id);grid();break}
 case 'dGroup':if(chosen.size<2)return toast('请选择至少两张生成作品');await changeDesk({mode:'stack',ids:[...chosen]});endBatch();flat=false;localStorage.flat19='0';view=localStorage.view='grid';grid();break
 case 'dStack':{
 const s=stackMap.get(id),m=new Map(state.items.map(a=>[a.id,a]));targetIds=s.all
 deskShow('<h2>作品组 · '+targetIds.length+' 张</h2><p>'+(s.manual?'手动选择的作品':'同目录、同执行参数，相邻间隔不超过 150 秒。种子可不同。')+' 下方包含筛选外的成员。</p>'+btn('dSplit','拆为单张','','soft')+'<div class="members19">'+targetIds.map(k=>'<div><img loading="lazy" src="'+media(m.get(k))+'"'+dragAttrs(m.get(k),0)+'><b class="cut">'+E(m.get(k).name)+'</b>'+btn('dMember','查看','','plain',k)+btn('dPin','选封面','','soft',k)+'</div>').join('')+'</div>');break}
 case 'dPin':await changeDesk({mode:'stack',ids:[id,...targetIds.filter(k=>k!==id)]});break
 case 'dSplit':await changeDesk({mode:'unstack',ids:targetIds});break
 case 'dMember':desk.close();await detail(id);break
 case 'dSettings':return folders()
 case 'dRestore':if(confirm('清除所有手动分组和拆分记录？不会改变原件。'))await changeDesk({mode:'restore'});break
 case 'dApply':await changeDesk({mode:'config',auto:$('auto19').checked,watch:$('watch19').value,ai:$('ai19').checked});break
 }
}


const menu20=document.createElement('div')
menu20.className='menu20'
function dismiss20(){menu20.remove()}
function pop20(e,actions){
 e.preventDefault();dismiss20()
 
 ;($('dialog').open?$('dialog'):document.body).append(menu20)
 menu20.innerHTML=''
 for(const [label,fn,danger] of actions.filter(Boolean)){
 const b=document.createElement('button');b.textContent=label;b.className=danger?'risk':'plain'
 b.onclick=()=>{dismiss20();Promise.resolve().then(fn).catch(fail)}
 menu20.append(b)
 }
 const r=menu20.getBoundingClientRect()
 menu20.style.left=Math.max(4,Math.min(e.clientX,innerWidth-r.width-8))+'px'
 menu20.style.top=Math.max(4,Math.min(e.clientY,innerHeight-r.height-8))+'px'
 menu20.firstChild.focus()
}
document.addEventListener('pointerdown',e=>{if(!menu20.contains(e.target))dismiss20()},true)
document.addEventListener('keydown',e=>{
 if(!menu20.isConnected)return
 if(e.key==='Escape'){e.stopImmediatePropagation();e.preventDefault();dismiss20()}
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();e.stopImmediatePropagation();(e.key==='ArrowDown'?e.target.nextElementSibling||menu20.firstChild:e.target.previousElementSibling||menu20.lastChild).focus()}
},true)
window.addEventListener('blur',dismiss20)
async function collect20(a){
 const row=await api('collect20',{id:a.id})
 state.items=[row,...state.items.filter(x=>x.id!==row.id)]
 grid();toast('原件已复制到生成作品，生成记录完整保留')
}
async function remove20(a,trash){
 if(!trash&&!confirm('从馆藏隐藏「'+a.title+'」？不删除原件，可在目录设置中恢复。'))return
 if(await api(trash?'trash20':'hide20',{id:a.id})){
 state.items=state.items.filter(x=>x.id!==a.id);chosen.delete(a.id);grid();toast(trash?'已移入回收站':'已从馆藏隐藏，原件保留')
 }
}
async function picAction20(i,op){
 if(dirty)return toast('请先保存当前修改')
 const a=record,file=a.images[i]
 if(op==='cover'){at=i;await act('cover');preview();return}
 if(op==='detach20'&&!confirm('解除这张效果图的关联？文件仍留在原处。\n'+file))return
 if(await api(op,{id:a.id,slot:i,file})){
 record=await api('detail',{id:a.id});at=Math.max(0,Math.min(i,record.images.length-1));syncTile();preview();toast('效果图已更新')
 }
}
document.addEventListener('contextmenu',e=>{
 if(editor20.open||desk.open||$('zoom').open)return
 const pic=e.target.closest('#strip [data-a=select],#visual img')
 if(pic&&record){
 const i=pic.dataset.a==='select'?+pic.dataset.id:at
 if(i<0||!record.images[i])return
 const isSource=record.file.toLowerCase()===record.images[i].toLowerCase()
 const local=record.images[i].toLowerCase().startsWith(record.dirs[0].toLowerCase()+'\\')
 return pop20(e,[['设为封面',()=>picAction20(i,'cover')],!isSource&&['解除效果图关联',()=>picAction20(i,'detach20')],!isSource&&[local?'副本移入回收站…':'外部文件移入回收站…',()=>picAction20(i,'picTrash20'),true]])
 }
 const card=e.target.closest('article[data-id]');if(!card)return
 const id=card.dataset.id
 if(card.dataset.a==='dEnter'){
 const pr=studioData().projects.find(x=>x.id===id)
 return pop20(e,[['打开项目',()=>act('dEnter',id)],['编辑 / 重命名',()=>{targetIds=[];projectEditor(pr)}],['删除项目…',()=>{if(confirm('删除「'+pr.name+'」项目及关联？所有素材保留。'))return changeDesk({mode:'delete',id})},true]])
 }
 const a=state.items.find(x=>x.id===id);if(!a)return
 pop20(e,[['查看详情',()=>detail(id)],['image','video'].includes(a.type)&&['编辑副本…',()=>openEdit20(a)],a.cat==='temp'&&a.type==='image'&&['收录为正式作品',()=>collect20(a)],[a.fav?'取消收藏':'加入收藏',()=>act('fav',id,card)],['关联项目',()=>projectPicker([id])],['定位原件',()=>api('show',{id})],['从馆藏移除…',()=>remove20(a,false)],['原件移入回收站…',()=>remove20(a,true)]])
})
function showZoom20(url,event){
 const z=$('zoom')
 z.innerHTML='<div class="zstage"><img draggable="false"></div><div class="zbar"><button id="zfit">适应</button><button id="z100">100%</button><button id="zr">重置</button><span id="zvalue"></span><button id="zfull">全屏</button><button id="zexit">退出</button></div>'
 const img=z.querySelector('img'),stage=z.firstChild
 let x=0,y=0,scale=1,full=false,drag=null
 function paint(){
 img.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')'
 $('zvalue').textContent=Math.round(scale*100)+'%'
 }
 function fit(){if(!img.naturalWidth)return;scale=Math.min(stage.clientWidth/img.naturalWidth,stage.clientHeight/img.naturalHeight);x=y=0;paint()}
 function wheel(e){e.preventDefault()
 const rect=stage.getBoundingClientRect(),px=e.clientX-rect.left-rect.width/2,py=e.clientY-rect.top-rect.height/2
 const next=Math.min(40,Math.max(.01,scale*Math.exp(-e.deltaY*.0015)))
 x=px-(px-x)*next/scale;y=py-(py-y)*next/scale;scale=next;paint()
 }
 stage.onwheel=wheel
 stage.onpointerdown=e=>{stage.setPointerCapture(e.pointerId);drag=[e.clientX-x,e.clientY-y]}
 stage.onpointermove=e=>{if(drag){x=e.clientX-drag[0];y=e.clientY-drag[1];paint()}}
 stage.onlostpointercapture=()=>drag=null
 $('zfit').onclick=$('zr').onclick=fit
 $('z100').onclick=()=>{x=y=0;scale=1;paint()}
 $('zfull').onclick=()=>{full=!full;api('full20',{on:full});$('zfull').textContent=full?'退出全屏':'全屏'}
 $('zexit').onclick=()=>z.close()
 z.onclose=()=>{if(z.open)return;if(full)api('full20',{on:false});z.replaceChildren()}
 z.showModal();img.onload=()=>{fit();if(event)wheel(event)};img.src=url
}
document.addEventListener('wheel',e=>{
 const img=e.target.closest('#visual img')
 if(img&&record&&!$('zoom').open){e.preventDefault();showZoom20(img.src,{preventDefault(){},clientX:e.clientX,clientY:e.clientY,deltaY:e.deltaY})}
},{passive:false})
let locations20={}
try{locations20=JSON.parse(localStorage.places20||'{}')}catch{}
const key20=()=>tab==='projects'?tab+projectId:tab
function remember20(){
 if(!state.rev||$('dialog').open&&record)return
 locations20[key20()]={search:$('search').value,local:$('scope-search').value,filter:{...filter},page,anchor218:anchor218(),y:window.scrollY,view,sort,expanded}
 try{localStorage.places20=JSON.stringify(locations20)}catch{}
}
function recall20(){
 const old=locations20[key20()]
 filter=old?.filter||{};expanded=!!old?.expanded;page=old?.page||1
 if(old){view=old.view||view;sort=old.sort||sort}
 clearSearch();$('search').value=old?.search||'';$('scope-search').value=old?.local||''
 grid();scrollTo(0,old?.y||0);restore218(old?.anchor218)
}
window.addEventListener('beforeunload',remember20)
const editor20=document.createElement('dialog')
editor20.id='studioEdit';document.body.append(editor20)
let session20=null
window.library.renderProgress(n=>{if(session20?.saving)$('edState').textContent='正在导出 '+n+'%'})
const controls20={light:'亮度',contrast:'对比度',sat:'饱和度',temp:'色温',hue:'色调',high:'高光',low:'阴影',exposure:'曝光',sharp:'锐度'}
const number20=(id,label,min,max,step=1)=>'<label>'+label+'<input type="number" data-set="'+id+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>'
const options20=(id,values)=>'<select data-set="'+id+'">'+Object.entries(values).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select>'
async function openEdit20(a){
 if(editor20.open)return
 const m=await api('probe20',{id:a.id}),video=m.type==='video'
 const base={width:m.width,height:m.height,x:0,y:0,cw:100,ch:100,rot:0,flip:false,flipY:false,filter:'none',format:'png',start:0,end:m.duration,speed:1,boxes:[],layers:[],...Object.fromEntries(Object.keys(controls20).map(k=>[k,0]))}
 const s=session20={a,m,c:structuredClone(base),undo:[],redo:[],selected:-1,mode:'move',at:0,serial:0,assets:[],timer:0,saving:false}
 editor20.innerHTML='<div class="etop"><b>编辑区</b><span class="cut">'+E(a.title||a.name)+'</span><div class="push"></div><button id="eUndo">撤销</button><button id="eRedo">重做</button><button id="eOriginal">对比原图</button><button id="eSave" class="primary">另存到编辑区</button><button id="eQuit">退出</button></div>'+
 '<div class="ework"><div class="ecol"><div id="eStage"><img id="eFrame"><video id="eClip" hidden></video><div id="eBox"></div></div><div class="eFoot">'+(video?'<input aria-label="预览位置" id="eTime" type="range" step=".04" min="0" max="'+m.duration+'"><button id="ePlay">预览 5 秒</button><button id="pause201">暂停 / 继续</button><button id="still201">精绘当前帧</button>':'')+'<button id="eZoom">放大查看</button><span id="edState">准备预览…</span><button id="eCancel">停止</button></div></div>'+
 '<div id="ePanel">'+(video?'<details name="tools202"><summary>时间 · '+m.duration.toFixed(2)+' 秒</summary><div class="ePair">'+number20('start','起点',0,m.duration,.01)+number20('end','终点',0,m.duration,.01)+number20('speed','倍速',.5,2,.05)+'</div></details>':'')+
 '<details name="tools202" open><summary>裁剪与尺寸</summary><button class="cropBtn primary" id="crop202">画布裁剪</button><details><summary>精确百分比</summary><small>裁剪按原画面百分比，旋转在裁剪后生效。</small><div class="ePair">'+number20('x','左 %',0,99)+number20('y','上 %',0,99)+number20('cw','宽 %',1,100)+number20('ch','高 %',1,100)+'</div></details><label><input type="checkbox" id="ratio202" checked> 锁定宽高比</label><div class="ePair">'+number20('width','宽 px',2,16384)+number20('height','高 px',2,16384)+'</div><div class="row wrap"><button id="eTurn">旋转 90°</button><button id="eFlip">水平翻转</button><button id="eFlipY">垂直翻转</button></div></details>'+
 '<details name="tools202"><summary>调色</summary><div class="row">'+options20('filter',{none:'无滤镜',warm:'暖阳',cool:'冷调',film:'胶片',mono:'黑白'})+'<button id="eNeutral">调色归零</button></div>'+Object.entries(controls20).map(([k,v])=>'<label class="eSlider">'+v+'<input type="range" min="'+(k==='sharp'?0:-100)+'" max="100" data-set="'+k+'"><small id="val'+k+'"></small></label>').join('')+'</details>'+
 '<details name="tools202"><summary>水印与贴纸</summary><div class="row"><button id="eText">添加文字</button><button id="eSticker">导入图片</button></div><div id="eLayers"></div></details>'+
 '<details name="tools202"><summary>局部马赛克</summary><button id="brush201">涂抹</button><button id="move201">移动图层</button><label>笔径 %<input id="diam201" type="range" min="1" max="40" value="10"></label><label>块大小<input id="block201" type="range" min="3" max="120" value="20"></label><button id="eDraw">在画面上框选</button><div id="eBoxes"></div></details>'+
 '<details name="tools202"><summary>保存副本</summary>'+(video?'MP4 · H.264 / AAC，保留首条音轨，宽高取偶数。':options20('format',{png:'PNG · 透明',jpg:'JPEG · 不透明',webp:'WebP · 无损'})+'<p>仅编辑当前静帧，按 8 位预览输出。</p>')+'<p>不覆盖原件。来源及原始生成记录留在本馆。</p><button id="eDir">更改保存目录</button><small id="ePath"></small></details></div></div>'
 editor20.showModal()
 const get=k=>editor20.querySelector('[data-set="'+k+'"]')
 const status=text=>{if(session20===s)$('edState').textContent=text}
 const checkpoint=()=>{s.undo.push(structuredClone(s.c));if(s.undo.length>40)s.undo.shift();s.redo=[]}
 const active=()=>s.c.layers[s.selected]
 const field=(k,label,v,min,max,step=1)=>'<label>'+label+'<input data-local="'+k+'" type="number" min="'+min+'" max="'+max+'" step="'+step+'" value="'+v+'"></label>'
 function rebuild(){
 for(const el of editor20.querySelectorAll('[data-set]')){let k=el.dataset.set;el.value=s.c[k];if($('val'+k))$('val'+k).textContent=s.c[k]}
 $('eFlip').classList.toggle('soft',s.c.flip);$('eFlipY').classList.toggle('soft',s.c.flipY)
 if(s.selected>=s.c.layers.length)s.selected=s.c.layers.length-1
 const l=active()
 $('eLayers').innerHTML=s.c.layers.map((item,i)=>'<button data-layer="'+i+'" class="'+(s.selected===i?'soft':'')+'">'+(item.src==null?'文字':'贴纸')+(i+1)+'</button>').join('')+(l?'<p>在画面上拖动当前图层</p>'+(l.src==null?'<input data-local="text" maxlength="120" value="'+E(l.text)+'"><input data-local="color" type="color" value="'+E(l.color)+'">':'')+'<div class="ePair">'+field('size','大小 %',l.size,1,150)+field('angle','角度',l.angle,-360,360)+field('opacity','不透明 %',l.opacity,0,100)+'</div><button id="eRemoveLayer">移除图层</button>':'')
 $('eBoxes').innerHTML=s.c.boxes.map((b,i)=>'<div data-box="'+i+'"><div class="ePair">'+field('block','块大小',b.block,3,120)+(b.points?field('diam','笔径 %',b.diam,1,40):field('w','宽 %',b.w,1,100)+field('h','高 %',b.h,1,100))+(video?field('start','从原片秒',b.start,0,m.duration,.01)+field('end','至原片秒',b.end,0,m.duration,.01):'')+'</div><button data-remove="'+i+'">移除区域 '+(i+1)+'</button></div>').join('')
 $('eUndo').disabled=!s.undo.length;$('eRedo').disabled=!s.redo.length
 }
 function overlay(){
 if(!s.c.layers.length)return ''
 const canvas=document.createElement('canvas'),ratio=Math.min(1,4096/Math.max(s.c.width,s.c.height))
 const w=canvas.width=Math.max(2,s.c.width*ratio),h=canvas.height=Math.max(2,s.c.height*ratio),ctx=canvas.getContext('2d')
 layers(ctx,w,h);return canvas.toDataURL().split(",")[1]}
 function layers(ctx,w,h){for(const l of s.c.layers){
 ctx.save();ctx.translate(l.x*w,l.y*h);ctx.rotate(l.angle*Math.PI/180);ctx.globalAlpha=l.opacity/100
 if(l.src!=null){const im=s.assets[l.src],width=w*l.size/100,height=width*im.naturalHeight/im.naturalWidth;ctx.drawImage(im,-width/2,-height/2,width,height)}
 else{ctx.fillStyle=l.color;ctx.font='600 '+Math.max(1,h*l.size/100)+'px "Microsoft YaHei",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(l.text,0,0)}
 ctx.restore()
 }
 return
 }
 async function draw(mode='frame'){
 if(session20!==s||s.saving)return
 clearTimeout(s.timer)
 const seq=++s.serial
 const save=mode==='save'
 if(save){s.saving=true;$('ePanel').inert=true;$('eSave').disabled=true}
 $('eClip').pause()
 status(save?'正在导出…':'正在渲染…')
 try{
 const c=s.c,clean={...c,...Object.fromEntries(Object.keys(controls20).map(k=>[k,0])),filter:'none',layers:[],boxes:[]}
 const raw=mode==='clip',key=JSON.stringify([clean,s.at])
 if(raw)clipAt=Math.max(c.start,s.at)
 if(mode==='frame'&&s.key!==key){
 resetScale()
 const url=await api('render20',{id:a.id,mode,c:clean,at:s.at})
 if(seq!==s.serial)return
 neutral.src=url;await neutral.decode();if(seq!==s.serial)return;s.key=key;lastKey=''
 }
 const masks=raw?[]:c.boxes.map(b=>b.points?mask(b,c.width,c.height).toDataURL().split(',')[1]:null)
 const r=mode==='frame'&&JSON.stringify(c)===JSON.stringify(clean)?neutral.src:await api('render20',{id:a.id,mode,c:raw?clean:c,at:s.at,layer:raw?'':overlay(),masks})
 if(save){
 state.items=[r.row,...state.items.filter(x=>x.id!==r.id)]
 grid();status('已保存 · '+r.row.name);$('edState').title=r.file
 return
 }
 if(session20!==s||seq!==s.serial)return
 $('eClip').hidden=mode!=='clip';$('eFrame').hidden=mode==='clip'
 if(mode==='clip'){resetScale();$('eClip').src=r;await $('eClip').play().catch(()=>{})}
 else{s.frame=r;$('eFrame').src=r}
 status(video?'原片 '+s.at.toFixed(2)+' 秒':'预览 · '+s.c.width+' × '+s.c.height)
 }catch(e){if(seq===s.serial)status(e.message)}
 finally{if(save&&session20===s){s.saving=false;$('ePanel').inert=false;$('eSave').disabled=false}}
 }
 function schedule(){
 if(s.orig){s.orig=false;$('eOriginal').textContent='对比原图'}
 if($('eBack')){$('eBack').textContent='对比原图';$('eBack').id='eOriginal'}
 if(neutral.naturalWidth&&!s.saving){quick();status('快速预览 · 正在精绘…')}
 clearTimeout(s.timer);s.serial++;s.timer=setTimeout(()=>draw(),95);$('eUndo').disabled=!s.undo.length;$('eRedo').disabled=!s.redo.length}
 function edit(fn){if(s.saving)return;s.last=null;checkpoint();fn();rebuild();schedule()}
 function quit(){
 if(s.saving){status('请先停止导出');return}
 clearTimeout(s.timer);s.serial++;session20=null;releaseEditor219();api('abort20').catch(()=>{});editor20.close();editor20.replaceChildren()
 }
 editor20.oncancel=e=>{e.preventDefault();quit()}
 editor20.oninput=e=>{
 if(s.saving)return
 const el=e.target,k=el.dataset.set,j=el.dataset.local
 if(el.id==='eTime'){s.at=+el.value;if(!clip.hidden&&s.at>=clipAt&&s.at<=clipAt+clip.duration*s.c.speed){clip.currentTime=(s.at-clipAt)/s.c.speed;quick()}else schedule();return}
 if(!k&&!j)return
 if(el!==s.last){checkpoint();s.last=el}
 let v=el.type==='range'||el.type==='number'?Math.min(+el.max,Math.max(+el.min,+el.value)):el.value
 if(j){const box=el.closest('[data-box]');(box?s.c.boxes[+box.dataset.box]:active())[j]=v}
 if(k){
 if(['width','height'].includes(k)&&$('ratio202').checked&&v){const other=k==='width'?'height':'width';get(other).value=s.c[other]=Math.min(16384,Math.max(2,Math.round(v*s.c[other]/s.c[k])))}
 s.c[k]=v
 if(['cw','ch','x','y'].includes(k)){
 const c=s.c;c.cw=Math.min(c.cw,100-c.x);c.ch=Math.min(c.ch,100-c.y)
 const [w,h]=[Math.round(c.cw*m.width/100),Math.round(c.ch*m.height/100)]
 ;[c.width,c.height]=c.rot%180?[h,w]:[w,h]
 for(const i of ['width','height','cw','ch'])if(i!==k)get(i).value=c[i]
 }
 if($('val'+k))$('val'+k).textContent=v
 if(k==='start'){s.at=v;$('eTime').value=v}
 }
 if(k in controls20||k==='filter'||j){clearTimeout(s.timer);s.serial++;quick();$('eUndo').disabled=false;return}
 schedule()
 }
 editor20.onchange=e=>{s.last=null;if(clip.hidden&&(e.target.dataset.set in controls20||e.target.dataset.set==='filter'||e.target.dataset.local))schedule()}
 editor20.ondblclick=e=>{const k=e.target.dataset.set;if(k in controls20)edit(()=>s.c[k]=0)}
 editor20.onclick=async e=>{
 const el=e.target.closest('button')
 if(!el||s.saving&&el.id!=='eCancel')return
 const c=s.c
 try{
 if(el.dataset.layer!=null){s.selected=+el.dataset.layer;s.mode='move';rebuild();return}
 if(el.dataset.remove!=null)return edit(()=>c.boxes.splice(+el.dataset.remove,1))
 switch(el.id){
 case 'crop202':await crop202();break;case 'eQuit':quit();break
 case 'eUndo':case 'eRedo':{
 const undo=el.id==='eUndo',from=undo?s.undo:s.redo,to=undo?s.redo:s.undo
 if(from.length){to.push(c);s.c=from.pop();rebuild();schedule()}break}
 case 'eOriginal':{resetScale();
 if(!video&&!a.external){clearTimeout(s.timer);s.serial++;s.orig=!s.orig;$('eFrame').src=s.orig?media(a,'original',true):s.frame;el.textContent=s.orig?'返回效果':'对比原图';if(!s.orig)schedule()}
 else{const prev=s.c;s.c=base;$('ePanel').inert=true;const task=draw();s.c=prev;try{await task}finally{if(session20===s)$('ePanel').inert=false};el.textContent='返回效果';el.id='eBack'}break}
 case 'eBack':el.id='eOriginal';el.textContent='对比原图';schedule();break
 case 'eTurn':edit(()=>{c.rot=(c.rot+90)%360;[c.width,c.height]=[c.height,c.width]});break
 case 'eFlip':edit(()=>c.flip=!c.flip);break
 case 'eFlipY':edit(()=>c.flipY=!c.flipY);break
 case 'eNeutral':edit(()=>{for(const k in controls20)c[k]=0;c.filter='none'});break
 case 'brush201':s.mode='brush';status('拖动涂抹，每笔可撤销');break;case 'move201':s.mode='move';break;case 'eDraw':if(c.boxes.length>=10)return status('最多 10 个区域');s.mode='box';status('拖动画面框选马赛克区域');break
 case 'eSticker':case 'eText':{
 if(c.layers.length>=12)return status('最多 12 个图层')
 let src
 if(el.id==='eSticker'){
 const data=await api('sticker20');if(!data)return
 const im=new Image();im.src=data;await im.decode();src=s.assets.push(im)-1
 }
 edit(()=>{s.mode='move';s.selected=c.layers.push({x:.5,y:.5,size:src==null?8:24,angle:0,opacity:90,text:'Roxy',color:'#ffffff',src})-1});break}
 case 'eRemoveLayer':edit(()=>c.layers.splice(s.selected,1));break
 case 'eDir':{const v=await api('editRoot20');if(v){state=v;grid();$('ePath').textContent=(await api('paths20')).edits}break}
 case 'eSave':await draw('save');break
 case 'pause201':if(!clip.hidden){if(clip.paused)await clip.play();else clip.pause()}break
 case 'still201':if(!clip.hidden){clip.pause();s.at=clipAt+clip.currentTime*s.c.speed;$('eTime').value=s.at;await draw()}break
 case 'ePlay':await draw('clip');break
 case 'eZoom':if(!clip.hidden){clip.pause();s.at=clipAt+clip.currentTime*s.c.speed;await draw()}if(s.frame)showZoom20($('eFrame').src);break
 case 'eCancel':clearTimeout(s.timer);s.serial++;await api('abort20');$('eClip').pause();status('已停止');break
 }
 }catch(err){status(err.message)}
 }
async function crop202(){
 clip.pause();clearTimeout(s.timer);let seq=++s.serial
 const c=s.c,turn=c.rot%180,im=new Image()
 status('准备裁剪…')
 im.src=await api('render20',{id:a.id,c:base,mode:'frame',at:s.at})
 await im.decode();if(session20!==s||seq!==s.serial)return
 const d=document.createElement('dialog');d.className='crop202'
 d.innerHTML='<div class="row wrap"><b>裁剪原画面</b><select aria-label="输出比例"><option value="0">自由</option><option value="orig">原比例</option><option value="1">1:1</option><option value="1.77777778">16:9</option><option value="0.5625">9:16</option><option value="1.33333333">4:3</option></select><span id="dims202"></span><div class="push"></div><button id="reset202">重置</button><button id="cancel202">取消</button><button class="primary" id="apply202">应用裁剪</button></div><div class="pad202"><div class="src202"><div class="rect202"></div></div></div>'
 document.body.append(d);const src=d.querySelector('.src202'),rect=d.querySelector('.rect202'),sel=d.querySelector('select')
 im.draggable=false;src.prepend(im);im.style.width='min(88vw,'+(68*im.naturalWidth/im.naturalHeight)+'vh)'
 for(const k of ['n','ne','e','se','s','sw','w','nw']){
 const h=document.createElement('i');h.dataset.edge=k;Object.assign(h.style,{left:k.includes('w')?'0':k.includes('e')?'100%':'50%',top:k.includes('n')?'0':k.includes('s')?'100%':'50%',cursor:k+'-resize'});rect.append(h)
 }
 let x=c.x/100,y=c.y/100,w=c.cw/100,h=c.ch/100,ratio=0,p
 const dims=()=>{let W=Math.max(2,Math.round(w*m.width)),H=Math.max(2,Math.round(h*m.height));if(video){W-=W%2;H-=H%2}return turn?[H,W]:[W,H]}
 function show(){Object.assign(rect.style,{left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'});$('dims202').textContent=dims().join(' × ')}
 d.showModal();show()
 $('reset202').onclick=()=>{x=y=ratio=0;w=h=1;sel.value='0';show()}
 sel.onchange=()=>{ratio=sel.value==='orig'?1:+sel.value?(turn?1/+sel.value:+sel.value)*m.height/m.width:0;if(ratio){w=Math.min(1,ratio);h=w/ratio;x=(1-w)/2;y=(1-h)/2}show()}
 const limit=(v,a,b)=>Math.max(a,Math.min(b,v))
 rect.onpointerdown=e=>{e.preventDefault();rect.setPointerCapture(e.pointerId);p={x,y,w,h,l:e.clientX,t:e.clientY,k:e.target.dataset.edge||'',r:src.getBoundingClientRect()}}
 rect.onlostpointercapture=()=>p=null
 rect.onpointermove=e=>{
 if(!p)return
 const dx=(e.clientX-p.l)/p.r.width,dy=(e.clientY-p.t)/p.r.height,k=p.k
 if(!k){x=limit(p.x+dx,0,1-w);y=limit(p.y+dy,0,1-h)}
 else{
 const L=k.includes('w'),R=k.includes('e'),T=k.includes('n'),B=k.includes('s'),a=L?p.x+p.w:R?p.x:p.x+p.w/2,b=T?p.y+p.h:B?p.y:p.y+p.h/2
 const W=L?a:R?1-a:2*Math.min(a,1-a),H=T?b:B?1-b:2*Math.min(b,1-b)
 w=limit(p.w+(L?-dx:R?dx:0),.01,W);h=limit(p.h+(T?-dy:B?dy:0),.01,H)
 if(ratio){w=Math.min(W,H*ratio,Math.max(.01,.01*ratio,(!L&&!R||(T||B)&&Math.abs(dy*ratio)>Math.abs(dx))?h*ratio:w));h=w/ratio}
 x=a-(L?w:R?0:w/2);y=b-(T?h:B?0:h/2)
 }
 show()
 }
 $('cancel202').onclick=()=>d.close()
 $('apply202').onclick=()=>{let [width,height]=dims();edit(()=>Object.assign(c,{width,height,x:x*100,y:y*100,cw:w*100,ch:h*100}));d.close()}
 d.onclose=()=>{d.remove();status('正在精绘…');schedule()}
}


 const frame=$('eFrame'),box=$('eBox')
 const fitFrame=()=>{
 if(!frame.naturalWidth)return
 const stage=$('eStage'),k=Math.min(stage.clientWidth/frame.naturalWidth,stage.clientHeight/frame.naturalHeight)
 frame.style.width=(frame.naturalWidth*k)+'px';frame.style.height=(frame.naturalHeight*k)+'px'
 }
 frame.onload=()=>{fitFrame();if(!s.last&&!down)invalidate()}
 const resize=new ResizeObserver(()=>{fitFrame();if(!clip.hidden||!live.hidden)quick()});resize.observe($('eStage'))
 function releaseEditor219(){
 resize.disconnect();cancelAnimationFrame(raf)
 cpu.onmessage=cpu.onerror=null;cpu.terminate()
 editor20.oninput=editor20.onchange=editor20.ondblclick=editor20.onclick=editor20.oncancel=null
 clip.onplay=clip.onseeked=clip.onloadeddata=clip.ontimeupdate=null
 clip.pause();clip.removeAttribute('src');clip.load()
 frame.onload=null;frame.removeAttribute('src');neutral.removeAttribute('src')
 for(const canvas of [sample,scratch,live])canvas.width=canvas.height=0
 reuse=task=null;queued=false
}
 frame.draggable=false
const live=document.createElement('canvas'),clip=$('eClip'),stage=$('eStage')
live.id='live201';live.style.cssText='position:absolute;pointer-events:none';stage.insertBefore(live,box)
const ctx=live.getContext('2d',{willReadFrequently:true}),scratch=document.createElement('canvas')
let down,stroke,origin,raf,neutral=new Image(),clipAt=0
function mask(b,w,h){
 const a=document.createElement('canvas');a.width=w;a.height=h
 const g=a.getContext('2d');g.strokeStyle='white';g.lineCap=g.lineJoin='round';g.lineWidth=b.diam*Math.min(w,h)/100
 g.beginPath();for(const [x,y] of b.points)g.lineTo(x*w,y*h)
 const [x,y]=b.points.at(-1);g.lineTo(x*w+.01,y*h);g.stroke();return a
}
const cpu=new Worker('tone213.js'),sample=document.createElement('canvas'),read=sample.getContext('2d',{willReadFrequently:true})
let task=null,reuse,queued=false,lastKey='',epoch=0,scale=1,dx=0,dy=0
function invalidate(){epoch++;queued=false;live.hidden=true;frame.style.opacity=''}
function resetScale(){scale=1;dx=dy=0;frame.style.transform='';invalidate()}
stage.title='滚轮放大局部 · 双击恢复适应窗口'
stage.ondblclick=()=>{resetScale();if(!clip.hidden)quick()}
stage.onwheel=e=>{
 if(!clip.hidden||down||!frame.naturalWidth||s.saving)return
 e.preventDefault()
 const r=stage.getBoundingClientRect(),z=Math.max(1,Math.min(6,scale*Math.exp(-e.deltaY*.0015)))
 if(z===1)return resetScale()
 const move=(d,x,w,max)=>Math.max(-max,Math.min(max,x-w/2-(x-w/2-d)*z/scale))
 dx=move(dx,e.clientX-r.x,r.width,Math.max(0,(frame.clientWidth*z-r.width)/2))
 dy=move(dy,e.clientY-r.y,r.height,Math.max(0,(frame.clientHeight*z-r.height)/2))
 scale=z;frame.style.transform='translate('+dx+'px,'+dy+'px) scale('+z+')'
 const was=!live.hidden;invalidate();if(was)quick()
}
cpu.onerror=()=>{invalidate();status('实时预览不可用，请松开滑块精绘')}
cpu.onmessage=({data:{d,id}})=>{
 const a=task;task=null;reuse=d
 if(session20!==s)return
 if(a&&id===epoch&&!s.orig&&!$('eBack')&&a.playing===!clip.hidden){
 const {w,h,x,y,width,height}=a
 if(live.width!==w||live.height!==h){live.width=w;live.height=h}
 Object.assign(live.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'})
 ctx.putImageData(new ImageData(d,w,h),0,0)
 live.hidden=false
 if(!a.playing)frame.style.opacity='0'
 decorate(a)
 }
 if(queued||!clip.hidden&&!clip.paused){queued=false;quick()}
}
function paint(){
 raf=0;if(session20!==s||s.orig||$('eBack'))return
 if(task){queued=true;return}
 const playing=!clip.hidden,src=playing?clip:neutral,c=s.c
 if(playing?clip.readyState<2:!src.naturalWidth)return
 const r=(playing?clip:frame).getBoundingClientRect(),g=stage.getBoundingClientRect()
 if(!r.width)return
 const left=Math.max(g.left,r.left),top=Math.max(g.top,r.top),width=Math.min(g.right,r.right)-left,height=Math.min(g.bottom,r.bottom)-top
 if(width<=0||height<=0)return
 const k=devicePixelRatio,w=Math.max(2,Math.round(width*k)),h=Math.max(2,Math.round(height*k))
 const u=(left-r.left)/r.width,v=(top-r.top)/r.height
 const key=[s.key,w,h,u,v,r.width,r.height].join('|')
 let pixels
 if(playing||lastKey!==key){
 sample.width=w;sample.height=h;read.imageSmoothingQuality='high'
 const sw=playing?clip.videoWidth:src.naturalWidth,sh=playing?clip.videoHeight:src.naturalHeight
 read.drawImage(src,u*sw,v*sh,width/r.width*sw,height/r.height*sh,0,0,w,h)
 pixels=read.getImageData(0,0,w,h).data;lastKey=playing?'':key
 }
 const params={filter:c.filter};for(const name in controls20)params[name]=c[name]
 task={playing,w,h,x:left-g.left,y:top-g.top,width,height,fw:r.width*w/width,fh:r.height*h/height,u,v}
 cpu.postMessage({pixels,w,h,c:params,buffer:reuse,id:epoch},[pixels?.buffer,reuse?.buffer].filter(Boolean));reuse=null
}
function decorate({playing,w,h,fw,fh,u,v}){
 const c=s.c

 for(const b of c.boxes){
 const at=playing?clipAt+clip.currentTime*c.speed:s.at
 if(video&&(at<b.start||at>b.end))continue
 const x=(b.x/100-u)*fw,y=(b.y/100-v)*fh,W=b.w*fw/100,H=b.h*fh/100
 scratch.width=Math.max(1,Math.round(c.width*b.w/100/b.block));scratch.height=Math.max(1,Math.round(c.height*b.h/100/b.block))
 scratch.getContext('2d').drawImage(live,x,y,W,H,0,0,scratch.width,scratch.height)
 ctx.save();ctx.imageSmoothingEnabled=false
 if(b.points){let a=mask({...b,diam:b.diam*Math.min(fw,fh)/Math.min(w,h),points:b.points.map(([x,y])=>[(x-u)*fw/w,(y-v)*fh/h])},w,h),q=a.getContext('2d');q.globalCompositeOperation='source-in';q.imageSmoothingEnabled=false;q.drawImage(scratch,0,0,w,h);ctx.drawImage(a,0,0)}
 else ctx.drawImage(scratch,x,y,W,H)
 ctx.restore()
 }
 ctx.save();ctx.translate(-u*fw,-v*fh);layers(ctx,fw,fh);ctx.restore()
}
function quick(){if(!raf)raf=requestAnimationFrame(paint)}
clip.onplay=clip.onseeked=clip.onloadeddata=quick;clip.ontimeupdate=()=>{if(!clip.hidden&&session20===s&&!$('eTime').matches(':active'))$('eTime').value=clipAt+clip.currentTime*s.c.speed}
function pos(e){const r=frame.getBoundingClientRect();return [Math.min(1,Math.max(0,(e.clientX-r.left)/r.width)),Math.min(1,Math.max(0,(e.clientY-r.top)/r.height))]}
frame.onpointerdown=e=>{
 if(s.saving||s.orig||$('eBack'))return
 down=pos(e)
 if(s.mode==='move'){
 let l=s.c.layers.map((v,i)=>[i,Math.hypot(v.x-down[0],v.y-down[1])]).sort((a,b)=>a[1]-b[1]||b[0]-a[0])[0]
 if(!l){down=null;return}
 s.selected=l[0];origin={...active()}
 }
 if(s.mode==='brush'&&s.c.boxes.length>=10){down=null;return status('最多 10 个区域')}
 frame.setPointerCapture(e.pointerId);clearTimeout(s.timer);s.serial++
 if(s.mode!=='box')checkpoint()
 if(s.mode==='brush'){stroke={x:0,y:0,w:100,h:100,points:[down],diam:+$('diam201').value,block:+$('block201').value,start:0,end:m.duration};s.c.boxes.push(stroke)}
 quick()
}
frame.onpointermove=e=>{
 if(!down)return
 const [x,y]=pos(e)
 if(stroke)stroke.points.push([x,y])
 else if(s.mode==='box'){
 const r=frame.getBoundingClientRect(),g=stage.getBoundingClientRect()
 Object.assign(box.style,{display:'block',left:r.left-g.left+Math.min(x,down[0])*r.width+'px',top:r.top-g.top+Math.min(y,down[1])*r.height+'px',width:Math.abs(x-down[0])*r.width+'px',height:Math.abs(y-down[1])*r.height+'px'})
 }else{active().x=Math.max(0,Math.min(1,origin.x+x-down[0]));active().y=Math.max(0,Math.min(1,origin.y+y-down[1]))}
 quick()
}
frame.onpointercancel=frame.onpointerup=e=>{
 if(!down)return
 const [x,y]=pos(e)
 if(s.mode==='box'){box.style.display='none';s.mode='move';if(Math.abs(x-down[0])>.005&&Math.abs(y-down[1])>.005)edit(()=>s.c.boxes.push({x:100*Math.min(x,down[0]),y:100*Math.min(y,down[1]),w:100*Math.abs(x-down[0]),h:100*Math.abs(y-down[1]),block:20,start:0,end:m.duration}))}
 down=stroke=null;rebuild();schedule()
}

 rebuild();$('ePath').textContent=(await api('paths20')).edits;await draw()
}

;(()=>{
 let current
 const gallery=$('gallery')
 const observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.target===current?.tile&&!e.isIntersecting)stop()})
 function stop(){
 const s=current;if(!s)return
 current=null;observer.disconnect();clearTimeout(s.timer)
 if(s.loading)api('stopHover21').catch(()=>{})
 if(s.v){s.v.pause();s.v.removeAttribute('src');s.v.load();s.v.remove()}
 }
 function valid(s){return s===current&&s.tile.isConnected&&s.tile.matches(':hover')&&!document.hidden&&!document.querySelector('dialog[open]')}
 document.addEventListener('change',e=>{
 if(e.target.id!=='hover212')return
 localStorage.hover212=e.target.checked?'on':'off'
 if(!e.target.checked)stop()
 })
 gallery.addEventListener('pointerover',e=>{
 if(localStorage.hover212==='off')return
 if(e.pointerType==='touch'||e.buttons)return
 const tile=e.target.closest('article[data-video21]')
 if(!tile||tile===current?.tile)return
 stop()
 const s=current={tile};observer.observe(tile)
 s.timer=setTimeout(async()=>{
 if(!valid(s)){if(current===s)stop();return}
 try{
 s.loading=true
 const r=await api('hover21',{id:tile.dataset.id});s.loading=false
 if(!valid(s))return
 const v=s.v=document.createElement('video')
 v.muted=v.defaultMuted=v.loop=v.playsInline=true
 v.disablePictureInPicture=true;v.className='hover21';v.style.cssText='pointer-events:none;opacity:0'
 v.onplaying=()=>{if(valid(s))v.style.opacity=1}
 v.onerror=()=>{if(current===s)stop()}
 v.src='roxy://derived/'+tile.dataset.id+'/'+r.key
 tile.querySelector('.cover img')?.insertAdjacentElement('afterend',v)
 if(!v.isConnected)tile.querySelector('.cover').prepend(v)
 await v.play()
 }catch{if(current===s)stop()}
 },210)
 })
 gallery.addEventListener('pointerout',e=>{if(current&&!current.tile.contains(e.relatedTarget))stop()})
 for(const name of ['pointerdown','dragstart','visibilitychange','scroll'])document.addEventListener(name,stop,true)
 for(const name of ['blur','pagehide'])window.addEventListener(name,stop)
 new MutationObserver(()=>{if(current&&!current.tile.isConnected)stop()}).observe(gallery,{childList:true,subtree:true})
 new MutationObserver(()=>{if(current&&document.querySelector('dialog[open]'))stop()}).observe(document.body,{attributes:true,attributeFilter:['open'],subtree:true})
})()

;init().catch(fail)

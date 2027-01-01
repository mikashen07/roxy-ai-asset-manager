// SPDX-License-Identifier: GPL-3.0-only
let syncRunning=false,cloudSelection=[],authorsText='',cloudProgress=null,cloudSummary=null,cloudStopping=false
const cloudLabels={new:'待匹配',ok:'已匹配',partial:'部分资料',miss:'站点未找到',error:'请求失败'}
function authorKey(a){return a.author?.trim()?'u:'+a.author.trim().toLowerCase():'unknown'}
function authorList(items){
 const map=new Map()
 for(let a of items){
  const key=authorKey(a)
  if(!map.has(key))map.set(key,{key,label:a.author?.trim()||'未知作者',count:0,covers:[]})
  let r=map.get(key)
  r.count++
  if(a.count&&r.covers.length<3)r.covers.push(a)
 }
 return [...map.values()].sort((a,b)=>a.key==='unknown'?1:b.key==='unknown'?-1:b.count-a.count||a.label.localeCompare(b.label,'zh-CN'))
}
function authorGallery(arr){
 let au=authorList(arr)
 $('heading').innerHTML='<div class="titlebar"><h1>按作者浏览</h1><span class="sub">'+au.filter(a=>a.key!=='unknown').length+' 位作者</span><div class="push"></div>'+btn('cloud','补全 LoRA 作者','cloud-download','soft')+'</div>'
 $('shelves').innerHTML=''
 $('tools').innerHTML='<div class="findAuthor">'+I('search')+'<input id="findAuthor" type="search" placeholder="查找作者" value="'+E(authorsText)+'"></div><small>按馆藏模型数量排序 · 点击作者查看作品</small>'
 $('tools').insertAdjacentHTML('beforeend','<div class="views214">'+switch218()+switches217()+'</div>')
 const author218=r=>'<button class="authorCard" data-a="openAuthor" data-id="'+E(r.key)+'"><div class="mosaic n'+r.covers.length+'">'+(r.covers.length?r.covers.map(a=>'<div class="part216">'+small216(a)+badge216(a)+'</div>').join(''):I('user-round'))+'</div><div class="authorLine"><span class="avatar">'+E([...r.label][0]?.toUpperCase())+'</span><div class="push cut"><strong>'+E(r.label)+'</strong><small>'+r.count+' 个模型</small></div>'+I('chevron-right')+'</div></button>'
 function render(){
  let rows=au.filter(a=>a.label.toLowerCase().includes(authorsText.toLowerCase()))
  let pages=Math.ceil(rows.length/60)
  page=Math.max(1,Math.min(page,pages))
  $('gallery').innerHTML=rows.length?'<div class="authorGrid">'+rows.slice((page-1)*60,page*60).map(author218).join('')+'</div>'+(!endless218()&&pages>1?'<div class="pages">'+(page>1?btn('prev','上一页'):'')+page+' / '+pages+(page<pages?btn('next','下一页'):'')+'</div>':''):'<div class="blank"><h3>没有找到作者</h3><p>添加模型后可手填作者或用 Civitai 补全 LoRA。</p></div>'
  mount218(rows,author218);icons()
 }
 $('findAuthor').oninput=e=>{authorsText=e.target.value;page=1;render()}
 render()
}
function weightMark(a){
 if(!a.weight&&!a.version)return ''
 return '<span class="versionMark cut">'+E([a.version,a.weight?'权重 '+a.weight:''].filter(Boolean).join(' · '))+'</span>'
}
function cloudDetail(a){
 if(a.cat!=='loras')return a.meta.author&&a.type==='model'?btn('openAuthor','同作者模型','users','plain',authorKey(a.meta)):''
 const c=a.cloud,field=c?.fields,w=c?.weight
 return '<div class="cloudbox"><div class="row wrap"><strong>'+E(c?.source||'Civitai')+'</strong><span class="tag">'+E(cloudLabels[c?.status||'new'])+'</span><div class="push"></div>'+btn('singleMatch',field?'重新匹配':'匹配此 LoRA','cloud-download','soft',a.id)+'</div>'+
 (field?'<p>'+E(field.title)+' · '+E(c.version)+'　'+E(field.base)+'</p><div class="row wrap">'+(field.author?btn('openAuthor',a.meta.author||field.author,'user-round','plain',authorKey({author:a.meta.author||field.author})):'')+btn('copyCloud','页面链接','link','plain','url')+'</div><b>推荐权重　'+E(w?.value||'未找到明确建议')+'</b>'+(w?'<small>'+E(w.source)+'</small><div class="evidence">'+E(w.quote)+'</div>':'')+'<details><summary>站点原始资料</summary><p>作者　'+E(field.author||'未提供')+'<br>触发词　'+E(field.trigger||'未提供')+'<br>标签　'+E(field.tags||'未提供')+'</p><div class="evidence">'+E(field.desc||'未提供介绍')+'</div>'+btn('copyCloud','复制触发词','copy','plain','trigger')+'</details>':'')+(c?.message?'<small>'+E(c.message.replace('无公开普通级效果图','资料已匹配 · 上次未返回符合普通级范围的公开效果图'))+'</small>':'')+'</div>'
}
function cloudSetup(ids=[]){
 cloudSelection=ids
 const all=state.items.filter(a=>a.cat==='loras'),prefs=state.syncPrefs||{count:1,auto:false}
 const n=all.filter(a=>a.cloudStatus==='new').length,err=all.filter(a=>['partial','error','miss'].includes(a.cloudStatus)).length
 const selections=new Set(ids.length?ids:batch?[...chosen]:visible.map(x=>x.id))
 const count=all.filter(a=>selections.has(a.id)).length
 cloudSelection=all.filter(a=>selections.has(a.id)).map(a=>a.id)
 const options=[['new','仅待匹配的 LoRA · '+n],['retry','重试缺失、未找到和失败项 · '+err],['missing','补足效果图及缺失资料'],['all','重新核对所有 LoRA · '+all.length]]
 if(batch&&!count&&!ids.length)return toast('选中项里没有 LoRA')
 if(count)options.splice(ids.length||batch?0:1,0,['selected',ids.length?'只匹配当前 LoRA':(batch?'只匹配批量勾选的 LoRA':'只匹配当前筛选的 LoRA')+' · '+count])
 let mode=(ids.length||batch)&&count?'selected':n?'new':err?'retry':'missing'
 openPop('<div class="onlineTop"><span class="symbol">'+I('cloud-download')+'</span><div><h2>LoRA 匹配</h2><p>按 SHA-256 核对文件版本，保留本地原件与手动资料。</p></div></div>'+
 '<label>Civitai 来源<select id="mirror20">'+Object.entries({auto:'自动 · civitai.red → civitai.work → civitai.com',red:'仅 civitai.red',work:'仅 civitai.work',official:'仅 civitai.com'}).map(([k,t])=>'<option value="'+k+'" '+(prefs.source===k?'selected':'')+'>'+t+'</option>').join('')+'</select></label><p>仅提交文件哈希和模型编号。第三方镜像不接收登录凭据。</p>'+
 '<div class="summaryBoxes">'+[['已索引',all.length],['待匹配',n],['已匹配',all.length-n-err],['待检查',err]].map(([t,k])=>'<div><b>'+k+'</b><small>'+t+'</small></div>').join('')+'</div>'+
 '<div class="row"><label>本次范围<select id="scope">'+options.map(([k,t])=>'<option value="'+k+'" '+(mode===k?'selected':'')+'>'+E(t)+'</option>').join('')+'</select></label><label>每个版本最多保存<select id="exampleCount">'+[0,1,3,5].map(k=>'<option value="'+k+'" '+(k===prefs.count?'selected':'')+'>'+(k?k+' 张效果图':'只取文字资料')+'</option>').join('')+'</select></label></div>'+
 '<label class="onlineOpt"><input type="checkbox" id="pg215" '+(prefs.pg13?'checked':'')+'>包含公开 PG-13 效果图（仅画廊封面模糊）</label><small id="tip215"></small>'+
 '<details><summary>自动匹配与隐私</summary><label class="onlineOpt"><input type="checkbox" id="autoCivi" '+(prefs.auto?'checked':'')+'>以后启动或刷新索引时，自动匹配新 LoRA</label><p>联网查询模型、版本和作者，按站点标签分类。权重从明确参数或说明中提取，原文可核对。默认仅普通级，跳过评级不明或受限的图片，长边最多 1400 像素。</p>'+
 '<div class="hint">联网时向所选站点提交文件哈希、模型编号并请求效果图，不上传模型、文件名或本地路径。首次匹配需要读取权重文件，建议在出图结束后操作。相同路径下大小或修改时间变化时会重新识别。</div></details>'+
 '<div class="split cloudFoot">'+btn('cloudSave','仅保存设置','settings-2','plain')+'<button class="primary" data-a="goCloud" '+(!all.length?'disabled':'')+'>'+I('cloud-download')+'开始匹配</button></div>','cloud','onlineModal')
 const hint=()=>$('tip215').textContent=+$('exampleCount').value?'已有资料可选「补足效果图及缺失资料」。':'当前只取文字。要下载效果图，请先选择张数。'
 $('exampleCount').onchange=hint;hint()
}
function updateCloud(info){
 cloudProgress=info;if($('syncTop'))$('syncTop').textContent='匹配中 '+info.done+'/'+info.total
 if(!$('matchProgress'))return
 $('matchProgress').value=info.total?info.done/info.total:0
 if(!document.querySelector('[data-a=cloudStop]')?.disabled)$('progressStage').innerText=info.stage
 $('progressFile').innerText=info.name
 $('doneCount').innerText=info.done+' / '+info.total+'　·　已下载 '+info.downloaded+' 张效果图'
}
window.library.syncprogress?.(updateCloud)
function showCloudProgress(){
 openPop('<h2>正在匹配 LoRA</h2><p id="progressStage">准备读取文件</p><strong id="progressFile" class="cut"></strong><progress id="matchProgress" max="1" value="0"></progress><p id="doneCount">正在准备…</p><div class="hint">每完成一项就保存到本地。需要时可停止，下次选择「补全效果图与缺失资料」继续。</div><div class="cloudFoot">'+btn('cloudBackground','后台运行','minimize-2','soft')+btn('cloudStop','停止并保留进度','square')+'</div>','matching','onlineModal')
 if(cloudProgress)updateCloud(cloudProgress);if(cloudStopping){const el=document.querySelector('[data-a=cloudStop]');if(el){el.disabled=true;el.textContent='正在停止…'}}
}
async function startCloud(mode,count,ids){
 if(syncRunning||busy||checking)return
 syncRunning=true;cloudProgress=null;cloudSummary=null;cloudStopping=false;$('syncTop').textContent='匹配中…';showCloudProgress()
 let response
 try{response=await api('syncCloud',{mode,count,ids})}
 catch(e){syncRunning=false;cloudStopping=false;$('syncTop').textContent='LoRA 匹配';if(screen==='matching')close();throw e}
 syncRunning=false;cloudStopping=false;$('syncTop').textContent='LoRA 匹配'
 const visibleProgress=screen==='matching';state=response.state;endBatch();grid()
 cloudSummary=response.result;if(visibleProgress)showCloudSummary();else{ $('syncTop').textContent='匹配结果';toast('匹配完成，点击顶部查看结果') }
}
function showCloudSummary(){
 const r=cloudSummary;if(!r)return cloudSetup();$('syncTop').textContent='LoRA 匹配';cloudSummary=null
 openPop('<h2>'+E(r.reason||'本次匹配完成')+'</h2><p>已处理 '+r.done+' / '+r.total+' 个 LoRA，新增 '+r.downloaded+' 张效果图</p><div class="summaryBoxes">'+[['资料已匹配',r.ok],['部分资料',r.partial],['未找到',r.miss],['失败',r.error]].map(([t,k])=>'<div><b>'+k+'</b><small>'+t+'</small></div>').join('')+'</div>'+
 (r.issues.length?'<p>以下列出前 80 项需要检查的记录。画廊可按匹配状态筛选。</p><div class="issues">'+r.issues.map(x=>'<div><b class="cut">'+E(x.name)+'</b><small>'+E(x.msg)+'</small></div>').join('')+'</div>':'')+'<div class="hint">作者没有提供触发词或未找到明确的权重建议时会留空。匹配记录与原作者介绍保存在馆内「介绍」目录。</div><div class="split cloudFoot">'+btn('cloudAgain','调整设置','settings-2','plain')+btn('cloudClose','查看 LoRA','images','primary')+'</div>','finished','onlineModal')
}
async function cloudAct(action,id){
 switch(action){
 case 'cloud':if(syncRunning){if($('dialog').open&&!close())return;showCloudProgress()}else if(cloudSummary)showCloudSummary();else cloudSetup();break
 case 'cloudAgain':cloudSummary=null;cloudSetup();break
 case 'cloudBackground':close();break
 case 'singleMatch':if(close())cloudSetup([id]);break
 case 'cloudStop':{cloudStopping=true;const el=document.querySelector('[data-a=cloudStop]');if(el){el.disabled=true;el.textContent='正在停止并保存进度…'}if($('progressStage'))$('progressStage').innerText='正在停止，请稍候…';await api('haltCloud');break}
 case 'cloudClose':close();tab=localStorage.tab='loras';filter={};clearSearch();grid(true);break
 case 'cloudSave':case 'goCloud':{
  let prefs={pg13:$('pg215').checked,source:$('mirror20').value,auto:$('autoCivi').checked,count:+$('exampleCount').value}
  const mode=$('scope').value
  await api('syncPrefs',prefs);state.syncPrefs=prefs
  if(action==='cloudSave'){close();toast('匹配设置已保存');return}
  await startCloud(mode,prefs.count,cloudSelection);break}
 case 'copyCloud':{
  let text=record.cloud?.fields[id]
  if(!text)return toast('暂无内容')
  await api('copy',{text});toast('已复制');break}
 case 'openAuthor':{
  if($('dialog').open&&!close())return
  endBatch();clearSearch();tab=localStorage.tab='all';filter={by:id,type:'model'};grid(true);break}
 }
}

function repoDetail21(a){
 if(a.type!=='model')return ''
 const r=a.repo21
 return (r?'<b>'+E(r.platform)+' · '+(r.exact?'SHA-256 一致':'手动链接')+'</b>':'')+(r?'<details><summary>来源与证据</summary><div class="evidence">'+E([r.fields.url,r.file,r.revision,r.sha,r.note,r.fields.desc,r.fields.architecture,r.fields.scale,r.fields.style].filter(Boolean).join('\n'))+'</div></details>':'')
}
function type21(a){
 const d=a.meta,r=a.repo21?.exact?a.repo21.fields:{},m=a.auto||{}
 const rows=[['作者',d.author],['架构',m.architecture||r.architecture],['版本',m.modelVersion||r.version],['兼容底模',d.base&&d.base!==(m.architecture||r.architecture)?d.base:'']]
 if(a.cat==='vae')rows.push(['精度',m.precision||r.precision],['用途',m.usage])
 if(a.cat==='controlnet')rows.push(['控制类型',m.control||r.control])
 if(a.cat==='upscale_models')rows.push(['放大倍率',m.scale||r.scale],['适用风格',r.style||d.tags])
 if(['checkpoints','diffusion_models'].includes(a.cat))rows.push(['参数',m.params||r.params])
 rows.push(['说明',d.desc?.slice(0,220)])
 const data=rows.filter(x=>x[1])
 return '<h2 style="overflow-wrap:anywhere">'+E(d.title||a.name)+'</h2><div class="brief202">'+(data.length?data.map(([k,v])=>'<div>'+k+'　'+E(String(v))+'</div>').join(''):'<small>暂无可核实的模型参数</small>')+'</div><details><summary>文件名与路径</summary><div class="path">'+E(a.file)+'</div></details>'
}

// SPDX-License-Identifier: GPL-3.0-only
let batch=false,chosen=new Set(),visible=[],expanded=false,placementDirty=false,detectToken=0
function endBatch(){chosen.clear();batch=false}
function labelsOf(a){return (a.groups||[]).map(id=>state.groups.find(g=>g.id===id)?.name).filter(Boolean)}
function shelfPass(a,id){return !id|| (id==='none'?!a.groups.length:a.groups.includes(id))}
function decorate(a){return labelsOf(a).join(' · ')}
function groupScopePass(g,k){return !g.scope||['all','fav','authors'].includes(k)||g.scope===k||g.scope==='base_models'&&['checkpoints','diffusion_models'].includes(k)||k==='base_models'&&['checkpoints','diffusion_models'].includes(g.scope)||g.scope==='more'&&more.includes(k)||k==='more'&&more.includes(g.scope)}
function groupsFor(items,k){const assigned=new Set(items.flatMap(a=>a.groups||[]));return state.groups.filter(g=>assigned.has(g.id)||groupScopePass(g,k)&&(!g.alias||k==='all'||k==='loras'&&!g.id.startsWith('wf-')||k==='workflows'&&g.id.startsWith('wf-')))}
function shelfBar(items,isLora,landingPage){
 const counts=new Map()
 for(let a of items){for(let k of a.groups.length?a.groups:['none'])counts.set(k,1+(counts.get(k)||0))}
 let gs=groupsFor(items,tab)
 let chips=[['','全部分类',items.length],['none','未分类',counts.get('none')||0],...gs.map(g=>[g.id,g.name,counts.get(g.id)||0])]
 let show=expanded?chips:chips.filter(([id],i)=>i<7||id&&id===filter.shelf)
 let tools='<div class="shelfBar">'+show.map(([id,name,n])=>'<button data-a="shelf" data-id="'+id+'" class="pill '+((filter.shelf||'')===id?'picked':'')+'">'+E(name)+' <small>'+n+'</small></button>').join('')+(chips.length>7?btn('expand',expanded?'收起':'更多',expanded?'chevron-up':'chevron-down','plain'):'')+btn('groups','管理分类','settings-2','plain')+'</div>'
 if(landingPage&&tab==='all')tools=''
 if(batch)tools+='<div class="batch row wrap"><b id="nchecked">已选 '+chosen.size+' 项</b>'+btn('selectpage',endless218()?'选中当前屏':'选中本页','','plain')+btn('selectall','选择筛选结果','','plain')+btn('deselect','清空','','plain')+'<div class="push"></div>'+btn('dPick','关联项目','folder-plus','soft')+(tab==='output'?btn('dGroup','组成一组','layers','soft'):'')+btn('rateBatch217','设置评级','tag','soft')+btn('applygroups','设置分类','tags','primary')+btn('endbatch','完成')+'</div>'
 $('shelves').innerHTML=tools
}
const newGroup=()=>'<div class="row make"><input id="newGroup" maxlength="32" placeholder="新分类名称，如 高张力战斗">'+btn('createGroup','新建','plus','soft')+'</div>'
function checks(ids,list=null){
 const scope=list|| (record?[record]:screen==='pickGroups'?state.items.filter(a=>chosen.has(a.id)):state.items.filter(a=>match(a,tab)))
 const groups=state.groups.filter(g=>ids.includes(g.id)||(!scope.length?groupScopePass(g,tab):scope.every(a=>groupScopePass(g,a.cat)))&&(!g.alias||scope.some(a=>(a.groups||[]).includes(g.id)||a.cat==='loras'&&!g.id.startsWith('wf-')||a.cat==='workflows'&&g.id.startsWith('wf-'))))
 return groups.map(g=>'<label class="pickGroup"><input type="checkbox" name="assignGroup" value="'+g.id+'" '+(ids.includes(g.id)?'checked':'')+'><span>'+E(g.name)+'</span></label>').join('')
}
function picked(){return [...document.querySelectorAll('input[name=assignGroup]:checked')].map(t=>t.value)}
function classifyFields(a){
 placementDirty=false
 return '<div class="classFields"><div class="split"><b>我的分类 · 可多选</b><small id="how">'+(a.explicit?'手动指定':a.cat==='loras'?'按本地标签和目录匹配':'未手动指定')+'</small></div><div class="checks" id="checks">'+checks(a.groups)+'</div><details><summary>新建分类</summary>'+newGroup()+'</details></div>'
}
function manageGroups(){
 let n=new Map(),items=state.items.filter(a=>match(a,tab))
 items.forEach(a=>a.groups.forEach(id=>n.set(id,(n.get(id)||0)+1)))
 openPop('<h2>管理分类 · '+E(cat[tab])+'</h2><p>分类属于当前馆；旧的通用分类仍可在各馆使用。点击数量可在当前馆查看项目，原文件位置保持不变。</p>'+newGroup()+'<div class="groupRows">'+groupsFor(items,tab).map(g=>'<div class="gRow row"><input maxlength="32" id="rename-'+g.id+'" value="'+E(g.name)+'" title="'+E(g.scope?cat[g.scope]||g.scope:'通用分类')+'">'+btn('jumpGroup',(n.get(g.id)||0)+' 项','chevron-right','plain',g.id)+btn('renameGroup','改名','','soft',g.id)+sq('deleteGroup','trash-2',g.id,'删除分类','plain danger')+'</div>').join('')+'</div><div class="hint">画风、人物等预设分类可以从 LoRA 文件夹名和本地标签匹配。自建分类由你指定。删除分类只取消归类。</div>','manageGroups')
}
function pickGroups(){
 if(!chosen.size)return toast('请先勾选文件')
 openPop('<h2>整理 '+chosen.size+' 项</h2><p>追加会保留已有分类，替换会覆盖已有分类。当前选择可跨页。</p><select id="howassign"><option value="append">追加到所选分类</option><option value="remove">从所选分类中移出</option><option value="replace">替换全部分类</option><option value="auto">清除手动指定，恢复自动匹配</option></select><div id="checks" class="checks">'+checks([],state.items.filter(a=>chosen.has(a.id)))+'</div>'+newGroup()+'<div class="split">'+btn('close','取消')+btn('commitBatch','确认整理','check','primary')+'</div>','pickGroups')
}
async function editGroup(mode,id){
 const input=mode==='new'?$('newGroup'):$('rename-'+id)
 if(mode==='remove'&&!confirm('删除「'+input.value+'」的归类关系？所有源文件和资料都会保留。'))return
 let ids=picked()
 const selected=screen==='pickGroups'?state.items.filter(a=>chosen.has(a.id)):[]
 const scope=record?record.cat:selected.length&&selected.every(a=>a.cat===selected[0].cat)?selected[0].cat:tab
 searchText=new WeakMap();state.groups=await api('group',{mode,id,name:input.value,scope})
 if(mode==='remove'){
  state.items.forEach(a=>a.groups=a.groups.filter(g=>g!==id))
  if(filter.shelf===id)delete filter.shelf
 }
 if(screen==='manageGroups')manageGroups()
 else{
  input.value=''
  ids.push(state.groups[0].id);$('checks').innerHTML=checks(ids)
  if(record){dirty=true;placementDirty=true;$('how').innerText='保存资料后生效'}
 }
 grid();toast(mode==='new'?'已创建分类':mode==='rename'?'已改名':'分类已删除，文件已保留')
}
async function placeItems(ids,mode){
 const groups=picked()
 if(mode==='replace'&&ids.length>1&&!confirm('替换这 '+ids.length+' 项的所有分类？'))return
 const updates=await api('place',{groups,ids,mode})
 let changes=new Map(updates.map(x=>[x.id,x]))
 searchText=new WeakMap();for(let a of state.items)if(changes.has(a.id))Object.assign(a,changes.get(a.id))
 if(record){record.groups=changes.get(record.id).groups;record.explicit=true;placementDirty=false;$('how').innerText='手动指定'}
 else{close();endBatch();grid();toast('已整理 '+updates.length+' 项')}
}
function folderChoice(arr){
 let dirs=new Set()
 for(let a of arr){
  if(!a.sub||a.sub==='.')continue
  const path=a.sub.replaceAll('\\','/').split('/')
  path.forEach((_,i)=>dirs.add(path.slice(0,i+1).join('/')))
 }
 if(!dirs.size)return ''
 const pairs=[...dirs].sort((a,b)=>a.localeCompare(b,'zh-CN',{numeric:true})).map(v=>[v,v])
 if(arr.some(a=>a.sub==='.'))pairs.unshift(['.','仅根目录'])
 return drop('subtree','全部子文件夹',pairs)
}
function inFolder(a,v){const s=a.sub.replaceAll('\\','/');return s===v||s.startsWith(v+'/')}
async function detect(choose=false){
 const seq=++detectToken
 openPop('<h2>检测 ComfyUI 目录</h2><p>正在检查本地文件夹…</p>','detect')
 let out=await api('detect',{choose})
 if(seq!==detectToken||screen!=='detect')return
 if(!out)return openDetection()
 const labels={models:'模型',input:'输入素材',output:'生成作品',temp:'临时预览'}
 const results=out.matches.map(({path,found,added},i)=>'<div class="detected"><b>'+E(path)+'</b><div class="row wrap">'+found.filter(k=>k!=='temp').map(k=>'<span class="tag">'+labels[k]+' · '+k+'</span>').join('')+'</div><div class="split">'+(found.includes('temp')?'<label class="pickGroup"><input type="checkbox" id="temp'+i+'"><span>同时加入 temp 临时预览</span></label>':'<small>未检测到临时目录</small>')+btn('connect',added?'刷新此索引':'加入索引','folder-plus','primary',i)+'</div></div>').join('')
 openDetection((results||'<div class="hint">没有匹配到标准目录。可选择整合包的上一级文件夹检测，或直接手动添加目录。</div>')+(out.partial?'<p>已达到检测目录上限，请选更具体的文件夹。</p>':''))
}
function openDetection(results=''){
 openPop('<h2>检测 ComfyUI 目录</h2><p>快速检测检查常用盘符和用户目录下的常见安装位置。指定位置检测最多向下找 3 层、480 个文件夹。仅在本机运行，选择加入后才建立索引。</p><div class="row wrap" style="margin-top:14px">'+btn('detect','快速检测','scan-search','primary')+btn('detectParent','指定位置检测','folder-search','soft')+btn('add','手动添加','','plain')+'</div>'+results+'<div class="hint">自定义输入和输出路径可用「添加索引 → 单独添加一种分类」分别指定，支持多个文件夹。temp 可能随 ComfyUI 退出而清理，索引不会备份原件。</div>','detect')
}
async function orgAction(action,id,el){
 switch(action){
 case 'groups':manageGroups();break
 case 'createGroup':await editGroup('new');break
 case 'renameGroup':await editGroup('rename',id);break
 case 'deleteGroup':await editGroup('remove',id);break
 case 'jumpGroup':if(!close())break;endBatch();clearSearch();filter={shelf:id};grid(true);break
 case 'expand':expanded=!expanded;grid();break
 case 'shelf':filter.shelf=id;grid(true);break
 case 'batch':batch=true;grid();break
 case 'endbatch':endBatch();grid();break
 case 'toggleitem':{
  if(chosen.has(id))chosen.delete(id);else chosen.add(id)
  const tile=el.closest('article')
  tile.classList.toggle('selected',chosen.has(id));tile.querySelector('.tick').innerHTML=chosen.has(id)?'✓':''
  $('nchecked').innerText='已选 '+chosen.size+' 项';break}
 case 'selectall':visible.forEach(x=>chosen.add(x.id));grid();break
 case 'selectpage':if(flow218){for(const el of flow218.host.children){const r=el.getBoundingClientRect();if(r.bottom>edge218()&&r.top<innerHeight)chosen.add(el.dataset.id)}grid();break}visible.slice((page-1)*60,page*60).forEach(x=>chosen.add(x.id));grid();break
 case 'deselect':chosen.clear();grid();break
 case 'applygroups':pickGroups();break
 case 'commitBatch':await placeItems([...chosen],$('howassign').value);break
 case 'openDetect':openDetection();break
 case 'detect':await detect();break
 case 'detectParent':await detect(true);break
 case 'connect':await scan('connect',{index:+id,cat:'comfy',temp:!!$('temp'+id)?.checked});break
 }
}
document.addEventListener('change',e=>{
 if(e.target.name==='assignGroup'&&record){placementDirty=true;dirty=true;$('how').innerText='保存资料后生效'}
 if(e.target.id==='howassign')$('checks').hidden=e.target.value==='auto'
})

// SPDX-License-Identifier: GPL-3.0-only
'use strict'
let importPlan=null
async function pickImport(){
 if(editor20.open)return
 if(busy||syncRunning||checking)return toast('正在处理，请稍后')
 const files=await api('importPick');if(files.length)await offerImport(files)
}
async function offerImport(files){
 if(editor20.open)return
 if(busy||syncRunning||checking)return toast('正在处理，请稍后')
 if(screen==='detail'&&record){
  if(dirty)return toast('请先保存详情中的修改，再拖入效果图或说明')
  const id=record.id
  const a=await api('detailDrop',{id,files})
  if(record?.id!==id)return
  const same=record.images.length===a.images.length&&files.every(file=>/\.(jpg|jpeg|png|webp|bmp|gif|avif)$/i.test(file));record=a;syncTile();await detail(id);toast(same?'效果图已存在，未重复复制':'已更新独立效果图或介绍')
  return
 }
 if($('dialog').open&&!close())return
 importPlan=await api('importPreview',{files,tab})
 renderImport()
}
function renderImport(){
 const v=importPlan
 const fallback=row=>{let last=localStorage['import:'+row.cat];return v.targets[row.cat]?.find(x=>x.path===last)?.path||v.targets[row.cat]?.[0]?.path||''}
 for(const row of v.rows)if(!v.targets[row.cat]?.some(x=>x.path===row.dest))row.dest=fallback(row)
 openPop('<h2>拖放导入文件</h2><p>已自动识别文件类别。可调整目标索引目录；复制而非移动原文件，已存在相同文件会跳过。</p>'+
 v.rows.map((r,i)=>'<div class="import-row"><strong class="cut">'+E(r.name)+'</strong><small>'+size(r.size)+(r.already?'　已经索引，将跳过':'')+'</small><label>分类<select data-import-cat="'+i+'">'+r.options.map(c=>'<option value="'+E(c)+'" '+(c===r.cat?'selected':'')+'>'+E(v.labels[c])+'</option>').join('')+'</select></label><label>存放位置<select data-import-dest="'+i+'">'+(v.targets[r.cat]||[]).map(x=>'<option value="'+E(x.path)+'" '+(x.path===r.dest?'selected':'')+'>'+E(x.path)+'</option>').join('')+'</select></label></div>').join('')+
 (v.errs.length?'<div class="hint">'+v.errs.map(E).join('<br>')+'</div>':'')+'<div class="row"><div class="push"></div>'+btn('close','取消')+(v.rows.length?btn('doImport','复制并导入','folder-plus','primary'):'')+'</div>','import','folders')
}
document.addEventListener('change',e=>{
 if(screen!=='import'||!importPlan)return
 const i=e.target.dataset.importCat,j=e.target.dataset.importDest
 if(i!=null){importPlan.rows[+i].cat=e.target.value;importPlan.rows[+i].dest='';renderImport()}
 else if(j!=null)importPlan.rows[+j].dest=e.target.value
})
async function cancelImport(){const el=document.querySelector('[data-a=cancelImport]');if(el){el.disabled=true;el.textContent='正在取消…'}await api('haltImport')}
window.library.importprogress?.(x=>{if(!$('importProgress'))return;$('importProgress').value=x.total?Math.min(1,x.bytes/x.total):0;$('importStage').innerText=x.stage+' · '+x.name+' · '+(x.index+1)+'/'+x.totalFiles})
async function doImport(){
 if(!importPlan||busy)return
 const rows=importPlan.rows.map(r=>({file:r.file,cat:r.cat,dest:r.dest}))
 if(rows.some(r=>!r.dest))return toast('请选择目标索引目录')
 busy=true
 openPop('<h2>正在导入</h2><p id="importStage">正在准备导入…</p><progress id="importProgress" max="1" value="0"></progress>'+btn('cancelImport','停止并保留已完成','square'),'importing')
 try{
  const result=await api('importFiles',{rows})
  state=result.state
  for(const r of rows)localStorage['import:'+r.cat]=r.dest
  const count=s=>result.report.filter(r=>r.status===s).length
  openPop('<h2>'+(result.canceled?'导入已停止':'导入完成')+'</h2><p>新增 '+count('copied')+'，跳过已有 '+count('existing')+'，失败 '+count('error')+'</p>'+result.report.map(r=>'<div class="source"><div class="push"><strong>'+E(r.name)+'</strong><small>'+E(r.target||r.message||'')+'</small></div><small>'+E(r.status==='copied'?'已复制':r.status==='existing'?'已存在':'失败')+'</small></div>').join('')+btn('close','完成','','primary'),'importResult','folders')
 }finally{busy=false;grid()}
}
document.addEventListener('dragover',e=>{if(e.dataTransfer?.types?.includes('Files')){e.preventDefault();e.dataTransfer.dropEffect='copy';document.body.classList.add('dragging')}})
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('dragging')})
document.addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('dragging')})
window.library.onDrop(files=>$('vision').open&&!$('dialog').open?visualDrop(files):offerImport(files).catch(fail))

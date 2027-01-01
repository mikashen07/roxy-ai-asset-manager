// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const lens=$('vision')
let searching=false,priorVision=null
function initializeLens(){
 lens.innerHTML='<div class="vhead"><span class="vlogo">'+I('scan-search')+'</span><div><b>AI 搜图</b><small>SigLIP 2　/　本地离线</small></div><button id="vexit" class="square plain" title="关闭">'+I('x')+'</button></div>'+
 '<div class="vdevice"><div class="vdeviceRow"><span class="chip16">'+I('cpu')+' 图像加速</span><div id="vdevices"><button data-mode="auto">自动</button><button data-mode="cpu">仅 CPU</button><button data-mode="gpu">优先 GPU</button></div><button id="vtest" class="plain">'+I('activity')+'测试设备</button></div><div class="vdline"><b id="vengine">读取设备设置…</b><span id="vwhy"></span></div><div id="vnote"></div></div>'+
 '<div class="vtools"><form id="vform"><select id="vscope" aria-label="搜索范围"><option value="all">全馆图片</option><option value="loras">LoRA 效果图</option><option value="output">生成作品</option><option value="image">图片文件</option></select><input id="vtext" maxlength="380" placeholder="试试「夜色中的红发剑士」" autocomplete="off"><button class="primary" id="vgo">'+I('search')+'搜索</button></form>'+
 '<div class="row"><button class="soft" id="vpick">'+I('image')+'选择参考图</button><span>也可拖入一张图片</span><div class="push"></div><button class="plain" id="vbuild">'+I('refresh-cw')+'更新索引</button></div></div>'+
 '<div id="vmsg"></div><div id="vgrid"></div>'
 $('vform').onsubmit=e=>{e.preventDefault();runVision({mode:'text',text:$('vtext').value})}
 $('vdevices').onclick=e=>{const mode=e.target.closest('[data-mode]')?.dataset.mode;if(mode)readDevice(mode)}
 $('vtest').onclick=()=>runVision({mode:'test'})
 $('vexit').onclick=()=>lens.close()
 $('vpick').onclick=()=>runVision({mode:'pick'})
 $('vbuild').onclick=()=>runVision({mode:'index'})
 $('vscope').onchange=()=>{if(priorVision&&priorVision.mode!=='pick'&&priorVision.mode!=='index')runVision(priorVision);else guide()}
 lens.onclose=()=>{if(searching)api('stopVision').catch(fail)}
 lens.onclick=async e=>{
  if(e.target===lens)lens.close()
  let card=e.target.closest('[data-hit]')
  if(card)try{await detail(card.dataset.hit);at=Number(card.dataset.slot);preview()}catch(e){$('vmsg').textContent=e.message}
 }
 guide();icons()
}
function guide(){
 priorVision=null;$('vgrid').innerHTML=''
 $('vmsg').innerHTML='<div class="vhelp"><b>描述想找的画面，或拖入参考图</b><p>支持中、英、日文。选择「LoRA 效果图」可按画面找模型，每个模型只展示最接近的一张图。</p><p>第一次会分析所选范围的图片，数量多时可能需要几分钟。已完成的进度会保留。图片和索引都留在电脑里。</p></div>'
}
let selectedDevice='auto',deviceRequest=0
function showPlan(plan){
 if(!plan)return
 const el=$('vengine')
 el.textContent=plan.gpu?'GPU · '+plan.device:'CPU'
 el.classList.toggle('gpu',!!plan.gpu)
 $('vwhy').textContent=plan.reason
}
async function readDevice(mode){
 const request=++deviceRequest
 if(mode)selectedDevice=mode
 $('vdevices').querySelectorAll('button').forEach(b=>b.disabled=true)
 $('vtest').disabled=true
 try{
  const state=await api('deviceStatus',mode?{mode}:{})
  if(request!==deviceRequest)return
  selectedDevice=state.mode
  $('vdevices').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===selectedDevice)))
  if(!searching)showPlan(state.plan)
  $('vnote').textContent=selectedDevice==='auto'?'建索引时自动检测。ComfyUI 启动后转 CPU，退出后恢复 GPU。':selectedDevice==='gpu'?'手动模式不避让 ComfyUI。显卡不可用时自动回退 CPU。':'仅使用处理器，不检查 ComfyUI。'
 }catch(e){$('vwhy').textContent=e.message}
 finally{if(request===deviceRequest&&!searching)lens.querySelectorAll('.vdevice button').forEach(b=>b.disabled=false)}
}
function openVision(q){
 if(busy||checking)return toast('请先等待目录检查完成')
 if(!lens.firstChild)initializeLens()
 if(!lens.open){lens.showModal();readDevice();if(priorVision&&lens.dataset.rev!==String(state.rev))guide();lens.dataset.rev=String(state.rev)}
 if(q){$('vscope').value='all';$('vtext').value='';runVision(q)}
 else $('vtext').focus()
}
function visualDrop(files){if(files[0])runVision({mode:'drop',file:files[0]})}
$('visionOpen').onclick=()=>openVision()
window.library.visionProgress(m=>{
 if(!searching||!$('vstage'))return
 showPlan(m.plan)
 $('vstage').textContent=m.phase+'　'+(m.total?m.done+' / '+m.total+'　复用 '+m.cached+' 张':'')
 $('vprogress').max=m.total||1;$('vprogress').value=m.done
})
async function runVision(q){
 if(searching)return
 const status=$('vmsg'),grid=$('vgrid')
 searching=true
 lens.querySelectorAll('form input,form select, .vtools button, .vdevice button').forEach(e=>e.disabled=true)
 grid.innerHTML='';lens.scrollTop=0
 status.innerHTML='<div class="split"><b id="vstage">正在准备…</b><button class="soft" id="vstop">停止</button></div><progress id="vprogress"></progress>'
 $('vstop').onclick=()=>api('stopVision').catch(fail)
 try{
  let r=await api('vision',{...q,scope:$('vscope').value})
  if(r.cancelled){status.textContent='已停止，已建立的索引可以继续使用。';return}
  showPlan(r.plan)
  if(q.mode==='test'){
   priorVision=null
   status.innerHTML='<div class="vhelp"><b>'+E(r.dmlUsed?'DirectML 推理通过':'CPU 推理通过')+'</b><p>内置样图预热后连续处理 3 次，平均每张 '+Number(r.ms)+' 毫秒。包含图片解码，不含模型加载。</p><p>'+E(r.plan.reason)+'</p></div>'
   return
  }
  priorVision=q
  if(q.mode!=='text')$('vtext').value=''
  const map=new Map(state.items.map(x=>[x.id,x]))
  const items=r.results.filter(h=>map.has(h.id))
  const msg=q.mode==='index'?'索引完成':items.length?'按相似度排序 · '+items.length+' 项':'没有可显示的结果'
  status.innerHTML='<div class="vsummary"><b>'+E(msg)+'</b>　'+E(r.label)+'</div><small>共 '+r.total+' 张 · 复用 '+r.cached+' 张 · 新增或更新 '+(r.total-r.cached-r.failed)+' 张'+(r.dmlUsed?' · 已调用 DirectML':'')+(r.switches?' · 切换设备 '+r.switches+' 次':'')+(r.failed?' · 跳过 '+r.failed+' 张':'')+'</small>'+(r.failed?'<details><summary>查看跳过原因</summary>'+r.skipped.map(E).join('<br>')+'</details>':'')
  grid.innerHTML=items.map((h,i)=>{
   const a=map.get(h.id)
   return '<button class="vcard" data-hit="'+E(h.id)+'" data-slot="'+h.slot+'" title="'+E(a.title)+'"><div>'+small216(a,h.slot)+'<small>'+(i+1)+'</small></div><b>'+E(a.title)+'</b><span>'+E(cat[a.cat]||a.cat)+(a.author?' · '+E(a.author):'')+'</span></button>'
  }).join('')
 }catch(e){status.textContent='未能完成 · '+e.message}
 finally{searching=false;lens.querySelectorAll('form input,form select, .vtools button, .vdevice button').forEach(e=>e.disabled=false)}
}

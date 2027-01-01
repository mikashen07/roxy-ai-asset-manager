// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const own=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k)
const isObj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const validText=x=>typeof x==='string'&&x.trim()&&!/^(none|null|disabled|未选择|关闭|无)$/i.test(x.trim())
// ComfyUI's Python serializer can emit NaN/Infinity in is_changed. Normalize only bare JSON constants, not quoted prompt text.
const parseGraph=s=>JSON.parse(s.replace(/"(?:\\.|[^"\\])*"|(?:-?Infinity|NaN)(?=[,\]}\s]|$)/g,m=>m[0]==='"'?m:'null'))
const fmt=x=>typeof x==='number'&&Number.isFinite(x)?String(x):typeof x==='string'?x:null
const labelNode=(id,n)=>String(n?._meta?.title||n?.class_type||'未知节点')+' #'+id
function generationInfo(raw, dimensions, filename=''){
 const sections=[],warnings=[],rows=[]
 let graph=null
 try{const parsed=parseGraph(raw.prompt||'null');if(isObj(parsed)&&Object.values(parsed).some(n=>isObj(n)&&isObj(n.inputs)))graph=parsed}catch{}
 const add=(list,label,value,source='')=>{if(value!==null&&value!==undefined&&String(value).trim())list.push({label,value:String(value),source})}
 if(dimensions?.width&&dimensions?.height)add(rows,'图片实际尺寸',dimensions.width+' × '+dimensions.height)
 const warn=t=>{if(!warnings.includes(t))warnings.push(t)}
 if(!graph){
  // A1111 embeds readable parameters, unlike ComfyUI's execution graph.
  if(validText(raw.parameters)){
   const text=raw.parameters.replace(/\r\n/g,'\n'),neg=text.indexOf('\nNegative prompt:'),opts=text.search(/\nSteps:\s*\d+/)
   const end=opts>=0?opts:text.length, posEnd=neg>=0&&neg<end?neg:end
   add(rows,'正向提示词',text.slice(0,posEnd).trim())
   if(neg>=0&&neg<end)add(rows,'负向提示词',text.slice(neg+17,end).trim())
   if(opts>=0)add(rows,'生成参数',text.slice(opts+1))
  }else if(validText(raw.prompt)){
   if(/^[\s]*[\[{]/.test(raw.prompt))warn('提示词记录是未知 JSON 格式，请展开原始记录。');else add(rows,'提示词',raw.prompt)
  }else if(raw.workflow)warn('仅发现工作流，无法确认实际使用的提示词。')
  else warn('此图片没有可读取的生成信息。')
  return {rows,sections,warnings,raw}
 }
 const nodes=graph, ids=Object.keys(nodes), link=x=>Array.isArray(x)&&x.length===2&&own(nodes,String(x[0]))&&Number.isInteger(x[1])?String(x[0]):null
 const upstream=roots=>{
  const seen=new Set(),queue=roots.map(x=>typeof x==='string'&&own(nodes,x)?x:link(x)).filter(Boolean)
  while(queue.length){const id=queue.shift();if(seen.has(id))continue;seen.add(id)
   const n=nodes[id];for(const x of Object.values(n.inputs||{})){const k=link(x);if(k&&!seen.has(k))queue.push(k)}}
  return [...seen]
 }
 const get=x=>link(x)?nodes[link(x)]:null
 const getId=x=>link(x)
 const direct=(inputs,key)=>fmt(inputs?.[key])
 const textFrom=(value,seen=new Set())=>{
  if(typeof value==='string')return [{value,source:''}]
  const id=link(value);if(!id||seen.has(id))return []
  const n=nodes[id],inp=n.inputs||{},type=String(n.class_type||'')
  const visited=new Set(seen).add(id),src=labelNode(id,n)
  if(type==='XB_ImagePromptPreset'&&value[1]===0&&typeof inp.internal_prompt==='string')return [{value:inp.internal_prompt,source:src+' · 原始输入（预设可能进一步处理）'}]
  if(/^(?:CLIPTextEncode|CLIPTextEncodeSDXL|CLIPTextEncodeFlux|CLIPTextEncodeSD3|CLIPTextEncodeHunyuanDiT|TextEncodeQwenImageEdit)/i.test(type)){
   const keys=['text','text_g','text_l','clip_l','t5xxl','prompt'].filter(k=>own(inp,k))
   return keys.flatMap(k=>textFrom(inp[k],visited).map(t=>({...t,source:t.source||src+(keys.length>1?' · '+k:'')})))
  }
  if(/^(?:ConditioningCombine|ConditioningConcat|ConditioningAverage|ConditioningSetArea|ConditioningSetMask|ConditioningSetTimestepRange)/i.test(type)){
   return Object.keys(inp).filter(k=>/^conditioning(?:_|$)|^conditioning_to$|^conditioning_from$/.test(k)).flatMap(k=>textFrom(inp[k],visited))
  }
  // Literal text nodes only, not arbitrary text fields in unrelated nodes.
  if(/^(?:PrimitiveString|String|Text|string|TextInput|StringInput|PrimitiveNode)$/i.test(type)&&typeof (inp.value??inp.text)==='string')return [{value:inp.value??inp.text,source:src}]
  return []
 }
 // PreviewImage outputs a real PNG in ComfyUI's temp directory with full generation metadata.
 const saverIds=ids.filter(id=>/^(?:SaveImage|SaveAnimated|SaveWEBM|SaveVideo|VHS_VideoCombine)/i.test(nodes[id].class_type||''))
 const previewIds=ids.filter(id=>/^PreviewImage$/i.test(nodes[id].class_type||'')&&link(nodes[id].inputs?.images))
 let candidates=[...saverIds,...previewIds]
 if(candidates.length>1&&filename){
  const stem=filename.replace(/\.[^.]+$/,'').toLowerCase()
  const matching=saverIds.filter(id=>{const s=nodes[id].inputs?.filename_prefix;if(typeof s!=='string')return false;const leaf=s.split(/[\\/]/).pop().toLowerCase();return stem===leaf||stem.startsWith(leaf+'_')})
  if(matching.length===1)candidates=matching
 }
 if(!candidates.length){warn('未识别到保存或预览输出节点，不猜测使用了哪些分支。');return {rows,sections,warnings,raw}}
 if(candidates.length>1)warn('图片记录包含多个保存或预览分支，无法唯一确定输出；分别列出候选，不合并提示词。')
 for(const saver of candidates){
  const branch=upstream([saver])
  const samplers=branch.filter(id=>/^(?:KSampler(?:Advanced)?|SamplerCustom(?:Advanced)?)$/i.test(nodes[id].class_type||''))
  if(!samplers.length){warn('输出 '+labelNode(saver,nodes[saver])+' 未识别到采样器；请查看原始工作流。');continue}
  for(const id of samplers){
   const n=nodes[id],inp=n.inputs||{},detail=[]
   const guider=get(inp.guider)?.inputs||{}, noise=get(inp.noise)?.inputs||{}, sampler=get(inp.sampler)?.inputs||{}, sigmas=get(inp.sigmas)?.inputs||{}
   const pos=inp.positive??guider.positive??guider.conditioning,neg=inp.negative??guider.negative
   for(const [label,v] of [['正向提示词',pos],['负向提示词',neg]]){
    const texts=textFrom(v)
    if(texts.length){for(let t of texts)add(detail,label,t.value.trim()||'（空提示词）',t.source)}
    else add(detail,label,v===undefined?'未记录':'未解析（动态或不支持的节点）')
   }
   const active=upstream([inp.model??guider.model,pos,neg])
   for(const activeId of active){
    const a=nodes[activeId],i=a.inputs||{},type=a.class_type||'',src=labelNode(activeId,a)
    for(const key of ['ckpt_name','unet_name','diffusion_model_name','model_name']){
     if(validText(i[key])&&/(?:loader|checkpoint)/i.test(type)&&!/lora|controlnet|upscale|clip|vae/i.test(type)){add(detail,'底模',i[key],src);detail.at(-1).resource=i[key];break}
    }
    if(/lora/i.test(type)){
     for(const [key,value] of Object.entries(i)){
      if(!/^lora_(?:name(?:_\d+)?|\d+)$/i.test(key)||!validText(value))continue
      const suffix=key.match(/_(\d+)$/)?.[1],s=suffix?i['strength_'+suffix]??i['strength_model_'+suffix]:i.strength_model??i.strength
      const clip=suffix?i['strength_clip_'+suffix]:i.strength_clip
      add(detail,'LoRA',value+(fmt(s)!==null?' · 模型权重 '+fmt(s):'')+(fmt(clip)!==null?' · CLIP 权重 '+fmt(clip):''),src);detail.at(-1).resource=value
     }
    }
   }
   for(const activeId of active){
    const node=nodes[activeId],i=node.inputs||{},type=node.class_type||''
    if(/^(?:CLIPLoader|DualCLIPLoader|TripleCLIPLoader|QuadrupleCLIPLoader)$/i.test(type)){
     for(const [k,value] of Object.entries(i))if(/^clip_name(?:[1-4]|_[1-4])?$/.test(k)&&validText(value))add(detail,'文本编码器',value,labelNode(activeId,node))
    }
   }
   for(const activeId of branch){
    const node=nodes[activeId],i=node.inputs||{}
    if(/^VAELoader$/i.test(node.class_type||'')&&validText(i.vae_name))add(detail,'VAE',i.vae_name,labelNode(activeId,node))
   }
   for(const [label,value] of [
    ['种子',((seed)=>typeof seed==='number'&&!Number.isSafeInteger(seed)?'超出安全整数范围，见原始 JSON':seed)(inp.seed??inp.noise_seed??noise.noise_seed??noise.seed)],
    ['采样器',inp.sampler_name??sampler.sampler_name],
    ['步数',inp.steps??sigmas.steps],['CFG',typeof (inp.cfg??guider.cfg)==='number'?Number((inp.cfg??guider.cfg).toFixed(8)):inp.cfg??guider.cfg],['调度器',inp.scheduler??sigmas.scheduler],['降噪',inp.denoise??sigmas.denoise],
    ['起始步',inp.start_at_step],['结束步',inp.end_at_step]
   ]){const f=fmt(value);if(f!==null)add(detail,label,f)}
   const lat=get(inp.latent_image??inp.latent)?.inputs
   if(lat&&fmt(lat.width)!==null&&fmt(lat.height)!==null)add(detail,'生成尺寸',fmt(lat.width)+' × '+fmt(lat.height))
   sections.push({title:(candidates.length>1?labelNode(saver,nodes[saver])+' · ':'')+'采样阶段 '+labelNode(id,n),rows:detail})
  }
 }
 return {rows,sections,warnings,raw}
}
module.exports={generationInfo}

// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const fs=require('node:fs').promises
async function workflowInfo(file){
 try{if(!/\.json$/i.test(file)||(await fs.stat(file)).size>32*1024*1024)return null
  const j=JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/,''))
  const visual=Array.isArray(j?.nodes)&&Array.isArray(j?.links)
  const nodes=visual?j.nodes:Object.values(j||{}).filter(n=>n&&typeof n.class_type==='string'&&n.inputs&&typeof n.inputs==='object')
  if(!nodes.length||!nodes.every(n=>n&&typeof (visual?n.type:n.class_type)==='string'))return null
  const types=nodes.map(n=>visual?n.type:n.class_type),g=new Set(),all=types.join(' ').toLowerCase()
  if(/character.?swap|h3.*swap/.test(all))g.add('wf-swap')
  if(/motion.?transfer/.test(all))g.add('wf-motion')
  if(/video|animate|wanvideo|hunyuanvideo|h3.*(ref2v|segment)/.test(all))g.add('wf-video')
  if(/upscale|ultrasharp|animesharp|superresolution/.test(all))g.add('wf-upscale')
  if(/sampler|sampling/.test(all)&&!g.has('wf-video')&&!g.has('wf-swap')&&!g.has('wf-motion')){
   if(/loadimage|vaeencode|inpaint|image.?to.?image/.test(all))g.add('wf-i2i')
   else if(/empty.*latent|latent.*empty|textencode|cliptext/.test(all))g.add('wf-t2i')
  }
  return {format:visual?'visual':'api',nodeCount:nodes.length,groups:[...g]}
 }catch{return null}
}
module.exports={workflowInfo}

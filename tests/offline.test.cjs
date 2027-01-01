// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const zlib = require('node:zlib')
const path = require('node:path')
const os = require('node:os')
const { Catalog, pngInfo } = require('../app/catalog')
const clean = require('../app/clean')
const formats = require('../app/formats')
const { plan } = require('../app/devices')
const { allowedImage, safeUrl, verify, lookup } = require('../app/civitai')
const sha='A'.repeat(64)
const version={id:2,modelId:1,model:{name:'Sample',type:'LORA'},files:[{hashes:{SHA256:sha}}],images:[]}
const workflow='{"nodes":[],"links":[]}'
function chunk(tag,data){
 const header=Buffer.alloc(8),crc=Buffer.alloc(4)
 header.writeUInt32BE(data.length)
 header.write(tag,4)
 crc.writeUInt32BE(zlib.crc32(Buffer.concat([header.subarray(4),data])))
 return Buffer.concat([header,data,crc])
}
function png(){
 const header=Buffer.alloc(13)
 header.writeUInt32BE(1,0)
 header.writeUInt32BE(1,4)
 header[8]=8
 header[9]=2
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
 chunk('tEXt',Buffer.from('workflow\0'+workflow)),chunk('IDAT',zlib.deflateSync(Buffer.from([0,82,63,180]))),chunk('IEND',Buffer.alloc(0))])
}
function temp(t){
 const p=fs.mkdtempSync(path.join(os.tmpdir(),'roxy-test-'))
 t.after(()=>fs.rmSync(p,{recursive:true,force:true}))
 return p
}
test('media types and AI scope',()=>{
 assert.equal(formats.get('a.mp4').mime,'video/mp4')
 assert.equal(formats.get('a.flac').kind,'audio')
 assert.equal(formats.ai.includes('png'),true)
 assert.equal(formats.ai.includes('mp4'),false)
})
test('automatic accelerator yields to other work',()=>{
 assert.equal(plan('auto',{id:0,name:'Mock'},1).gpu,false)
 assert.equal(plan('auto',null,-1).gpu,false)
 assert.equal(plan('cpu').gpu,false)
})
test('statically generated PNG and lossless clean copy',async t=>{
 const d=temp(t),f=path.join(d,'original.png'),g=path.join(d,'copy.png')
 const bytes=png()
 fs.writeFileSync(f,bytes)
 assert.equal((await pngInfo(f)).raw.workflow,workflow)
 await clean(f,g)
 assert.deepEqual(fs.readFileSync(f),bytes)
 const result=fs.readFileSync(g)
 assert.ok(!result.includes(Buffer.from('workflow')))
 assert.deepEqual(result.subarray(result.indexOf('IDAT')),bytes.subarray(bytes.indexOf('IDAT')))
 await assert.rejects(clean(f,g))
})
test('empty library, scan and SQLite integrity',async t=>{
 const c=new Catalog(temp(t))
 try{
 await c.scan()
 assert.equal(c.data.size,0)
 fs.writeFileSync(path.join(c.roots.find(r=>r.cat==='assets').path,'sample.png'),png())
 await c.scan()
 assert.equal(c.data.size,1)
 assert.equal(c.db.prepare('pragma integrity_check').get().integrity_check,'ok')
 }finally{c.db.close()}
})
test('version mismatch and unapproved source rejected',()=>{
 assert.throws(()=>verify(version,'B'.repeat(64)))
 assert.throws(()=>verify({...version,model:{type:'Checkpoint'}},sha))
 assert.throws(()=>safeUrl('https://invalid.example/api/',true,'auto'))
})
test('mock source fallback without any HTTP request',async()=>{
 let calls=0
 const s={mode:'auto',controller:new AbortController(),fetch:async url=>{
 if(url.includes('/models/'))throw Error('missing')
 if(++calls===1)throw Error('offline')
 return version
 }}
 assert.equal((await lookup(s,sha,()=>{})).parsed.source,'civitai.work')
})
test('image eligibility is opt-in and fails closed',()=>{
 const x={url:'https://image.civitai.com/test.png',type:'image',minor:false,nsfw:false,nsfwLevel:2,isPublic:true}
 assert.equal(!!allowedImage(x),false)
 assert.ok(allowedImage(x,true))
 for(const change of [{minor:true},{isPublic:false},{requiresLogin:true},{nsfwLevel:null},{nsfw:true},{nsfwLevel:4}]){
 assert.ok(!allowedImage({...x,...change},true))
 }
})


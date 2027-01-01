// SPDX-License-Identifier: GPL-3.0-only
// Roxy Library 2.1.9. Original vector artwork for this source edition.
'use strict'
const p=require('node:path'),fs=require('node:fs')
const app=p.resolve(process.argv[2]),sharp=require(p.join(app,'node_modules/sharp'))
const ribbon='<path fill="#fff" d="M108 108h94q50 0 66 34 18-34 67-34h72v278h-75q-45 0-64 27-22-27-68-27h-92z"/><path fill="#afafff" d="M268 142q18-34 67-34h72v278h-75q-45 0-64 27z"/><path d="M151 181h53q99 1 63 91l-22 22 61 66h-67l-55-73v73h-45V181z" fill="#4435b5"/><path d="M184 222h28a20 20 0 1 1 0 40h-28z" fill="white"/><path fill="#ffcd57" d="M366 41q12 76 87 87-75 11-87 88-10-77-87-88 77-11 87-87"/>'
const logo='<rect x="9" y="9" width="494" height="494" rx="120" fill="url(#ink)"/>'+ribbon
const cover='<circle cx="735" cy="378" r="360" fill="#ebeaff"/><g transform="translate(423 168) rotate(-9 256 256)">'+logo+'</g><g fill="#8679e8"><circle cx="390" cy="385" r="21"/><circle cx="956" cy="155" r="16"/><circle cx="910" cy="754" r="29"/></g>'
function svg(body,w=512,h=512){return Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'"><defs><linearGradient id="ink" x2="0.85" y2="1"><stop stop-color="#8774fd"/><stop offset="1" stop-color="#4331bf"/></linearGradient></defs>'+body+'</svg>')}
;(async()=>{
 const sizes=[256,128,64,48,32,24,16],png=await Promise.all(sizes.map(n=>sharp(svg(logo)).resize(n).png().toBuffer()))
 await sharp(svg(logo)).png().toFile(p.join(app,'web/roxy.png'))
 await sharp(svg(cover,1064,936)).png().toFile(p.join(app,'web/cover.png'))
 const head=Buffer.alloc(6+16*sizes.length);head.writeUInt16LE(1,2);head.writeUInt16LE(sizes.length,4)
 let offset=head.length
 sizes.forEach((n,i)=>{let a=6+16*i;head[a]=head[a+1]=n%256;head.writeUInt16LE(1,a+4);head.writeUInt16LE(32,a+6);head.writeUInt32LE(png[i].length,a+8);head.writeUInt32LE(offset,a+12);offset+=png[i].length})
 fs.writeFileSync(p.join(app,'roxy.ico'),Buffer.concat([head,...png]),{flag:'wx'})
})().catch(e=>{console.error(e.message);process.exitCode=1})


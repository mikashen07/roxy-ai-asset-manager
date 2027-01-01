// SPDX-License-Identifier: GPL-3.0-only
const {parentPort}=require('node:worker_threads')
const {signature}=require('./studio')
const {pngInfo}=require('./catalog')
parentPort.on('message',async ({file,id})=>{
 try{parentPort.postMessage({id,value:signature(await pngInfo(file))})}
 catch{parentPort.postMessage({id,value:null})}
})

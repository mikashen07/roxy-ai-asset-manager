// SPDX-License-Identifier: GPL-3.0-only
const {contextBridge,ipcRenderer,webUtils}=require('electron')
contextBridge.exposeInMainWorld('library',{
 renderProgress:cb=>ipcRenderer.on('renderProgress',(_,value)=>cb(value)),
 updates19:cb=>ipcRenderer.on('updates19',(_,msg)=>cb(msg)),
 visionProgress:cb=>ipcRenderer.on('visionProgress',(_,m)=>cb(m)),
 startDrag:(id,slot)=>ipcRenderer.send('roxy:drag',id,slot),
 dragError:cb=>ipcRenderer.on('dragerror',(_,msg)=>cb(msg)),
 call:async(op,q)=>{const result=await ipcRenderer.invoke('roxy',op,q);if(result.error)throw Error(result.error);return result.value},
 onDrop:cb=>window.addEventListener('drop',e=>{if(!e.dataTransfer?.files?.length)return;e.preventDefault();const files=Array.from(e.dataTransfer.files).map(f=>webUtils.getPathForFile(f)).filter(Boolean);if(files.length)cb(files)}),
 check:cb=>ipcRenderer.on('check',(_,x)=>cb(x)),
 syncprogress:cb=>ipcRenderer.on('syncprogress',(_,x)=>cb(x)),
 importprogress:cb=>ipcRenderer.on('importprogress',(_,x)=>cb(x)),
 progress:cb=>ipcRenderer.on('progress',(_,n)=>cb(n))
})

// SPDX-License-Identifier: GPL-3.0-only
'use strict'
let src,yPlane,row
onmessage=({data:{pixels,w,h,c,buffer,id}})=>{
 if(pixels)src=pixels
 const d=buffer?.length===src.length?buffer:new Uint8ClampedArray(src.length)
 const [temp,sat]=({warm:[.13,.08],cool:[-.14,.04],mono:[0,-1],film:[.08,-.24]})[c.filter]||[0,0]
 const L=new Uint8Array(768),gain=2**(c.exposure/50),contrast=1+c.contrast*.0095,t=(c.temp/100+temp)*40
 for(let i=0;i<256;i++){
 const base=(i*gain-127.5)*contrast+127.5+c.light*.95+c.high*.9*(i/255)**2+c.low*.9*(1-i/255)**2
 for(let j=0;j<3;j++)L[i+j*256]=Math.max(0,Math.min(255,base+t*(1-j)))
 }
 const theta=c.hue*Math.PI/100,S=Math.max(0,1+c.sat/100+sat),cs=S*Math.cos(theta),sn=S*Math.sin(theta),sharp=c.sharp/40
 if(sharp&&yPlane?.length!==w*h){yPlane=new Uint8Array(w*h);row=new Uint16Array(w*h)}
 const chroma=S!==1||theta
 for(let i=0;i<d.length;i+=4){
 const r=L[src[i]],g=L[256+src[i+1]],b=L[512+src[i+2]]
 if(chroma||sharp){
 const y=.299*r+.587*g+.114*b
 if(sharp)yPlane[i>>2]=y+.5
 const u=(b-y)*.56433,v=(r-y)*.71327
 const U=Math.max(-128,Math.min(127,cs*u-sn*v)),V=Math.max(-128,Math.min(127,sn*u+cs*v))
 d[i]=y+1.402*V;d[i+1]=y-.344136*U-.714136*V;d[i+2]=y+1.772*U
 }else{d[i]=r;d[i+1]=g;d[i+2]=b}
 d[i+3]=src[i+3]
 }
 if(sharp&&w>=8&&h>=8){
 const a=yPlane,b=row
 for(let j=0;j<h;j++)for(let x=0,i=j*w;x<w;x++,i++){
 const l=Math.min(2,x),r=Math.min(2,w-1-x)
 b[i]=a[i-l]+4*a[i-(l?1:0)]+6*a[i]+4*a[i+(r?1:0)]+a[i+r]
 }
 for(let j=0;j<h;j++){
 const u=Math.min(j,2)*w,v=Math.min(h-1-j,2)*w
 for(let i=j*w,end=i+w;i<end;i++){
 const delta=sharp*(a[i]-(b[i-u]+4*b[i-(u?w:0)]+6*b[i]+4*b[i+(v?w:0)]+b[i+v])/256)
 const p=i*4;d[p]+=delta;d[p+1]+=delta;d[p+2]+=delta
 }}
 }
 postMessage({d,id},[d.buffer])
}

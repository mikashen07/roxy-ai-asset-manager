// SPDX-License-Identifier: GPL-3.0-only
const ext=file=>require('node:path').extname(file).slice(1).toLowerCase()
const entries=new Map()
for(const [kind,groups] of Object.entries({
 image:'jpeg:jpg,jpeg,jfif,jpe,pjpeg png:png,apng webp:webp gif:gif bmp:bmp,dib avif:avif x-icon:ico tiff:tif,tiff vnd.adobe.photoshop:psd,psb heic:heic,heif,hif jxl:jxl x-tga:tga x-exr:exr x-portable-pixmap:ppm,pgm,pbm,pnm x-pcx:pcx jp2:jp2,j2k x-raw:dng,cr2,cr3,nef,arw,rw2,orf,raf,pef,srw',
 video:'mp4:mp4,m4v,f4v webm:webm quicktime:mov,qt x-matroska:mkv x-msvideo:avi mpeg:mpg,mpeg,vob,m2v x-ms-wmv:wmv,asf x-flv:flv mp2t:ts,mts,m2ts 3gpp:3gp,3gpp 3gpp2:3g2 ogg:ogv h265:hevc,h265 h264:h264',
 audio:'mpeg:mp3,mp2 wav:wav,wave flac:flac ogg:ogg,oga,opus aac:aac,adts mp4:m4a,m4b x-ms-wma:wma aiff:aiff,aif,aifc ac3:ac3 eac3:eac3 x-matroska:mka x-ape:ape x-wavpack:wv webm:weba amr:amr'
}))for(const group of groups.split(' ')){
 const [type,suffix]=group.split(':')
 for(const e of suffix.split(','))entries.set(e,{kind,mime:kind+'/'+type})
}
const list=k=>[...entries.keys()].filter(e=>!k||entries.get(e).kind===k)
const ai='jpg jpeg png webp tif tiff gif avif jfif apng jpe'.split(' ')
const derived=file=>entries.get(ext(file))?.kind==='image'&&!('png jpg jpeg jfif jpe pjpeg webp gif bmp avif apng ico'.split(' ').includes(ext(file)))
const fullIdentity=file=>'png jpg jpeg jfif webp gif bmp avif apng ico'.split(' ').includes(ext(file))
module.exports={fullIdentity,list,ai,ext,derived,get:file=>entries.get(ext(file))}


'use strict';
const q = id => document.getElementById(id);
const status = q('status'), file = q('file'), sample = q('sample'), clean = q('clean'), img = q('original'), download = q('download');
const limit = 15 * 1024 * 1024;
let original, output, revision = 0;
const revoke = value => { if (value) URL.revokeObjectURL(value); };
function inspect(buffer) {
  const v = new DataView(buffer);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) throw new Error('Choose a valid JPEG photo.');
  const seen = {exif:false, gps:false, xmp:false, iptc:false, comment:false};
  for (let p=2; p+4<=v.byteLength && v.getUint8(p)===255;) {
    while (p+1<v.byteLength && v.getUint8(p+1)===255) p++;
    if (p+4>v.byteLength) break;
    const marker=v.getUint8(p+1);
    if (marker===218 || marker===217) break;
    if (marker===1 || (marker>=208 && marker<=215)) {p+=2;continue;}
    const n=v.getUint16(p+2), start=p+4, end=p+2+n;
    if(n<2 || end>v.byteLength) break;
    if(marker===237) seen.iptc=true;
    if(marker===254) seen.comment=true;
    if(marker===225) {
      const label=new TextDecoder().decode(new Uint8Array(buffer,start,Math.min(32,end-start)));
      if(label.startsWith('http://ns.adobe.com/')) seen.xmp=true;
      if(label.startsWith('Exif\0\0')) {
        seen.exif=true;
        const t=start+6;
        if(t+8<=end) {
          const order=v.getUint16(t), le=order===0x4949;
          if ((le||order===0x4d4d) && v.getUint16(t+2,le)===42) {
            const dir=t+v.getUint32(t+4,le);
            if(dir>=t+8 && dir+2<=end) {
              const count=Math.min(v.getUint16(dir,le), Math.floor((end-dir-2)/12));
              for(let i=0;i<count;i++) if(v.getUint16(dir+2+12*i,le)===0x8825) seen.gps=true;
            }
          }
        }
      }
    }
    p=end;
  }
  return seen;
}
function rows(target, data, label) {
  target.replaceChildren();
  for (const [name,value] of Object.entries({'Source':label,'EXIF':data.exif,'GPS tags':data.gps,'XMP':data.xmp,'APP13 (may contain IPTC)':data.iptc,'JPEG comment':data.comment})) {
    const dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=name; dd.textContent=typeof value==='boolean'?(value?'Found':'Not detected'):value; target.append(dt,dd);
  }
}
function clearSelection() {
  revoke(original); revoke(output); original=output=undefined;
  img.hidden=true; img.removeAttribute('src'); clean.disabled=true;
  download.hidden=true; download.removeAttribute('href'); q('source-meta').replaceChildren(); q('result-meta').replaceChildren();
}
async function load(blob,label,id) {
  if(id!==revision) return;
  if(blob.size>limit) throw new Error('Choose a JPEG under 15 MB.');
  const data=inspect(await blob.arrayBuffer()); if(id!==revision) return;
  original=URL.createObjectURL(blob);img.src=original;
  await img.decode(); if(id!==revision) return;
  if(img.naturalWidth*img.naturalHeight>32000000) throw new Error('Choose a photo with fewer than 32 megapixels.');
  img.hidden=false;rows(q('source-meta'),data,label);clean.disabled=false;
  status.textContent=data.gps?'GPS tags found in the original.':'No EXIF GPS directory detected.';
}
function failure(error,id){if(id!==revision)return;clearSelection();status.textContent=error.message||'That JPEG could not be opened.';}
file.addEventListener('change',async()=>{const blob=file.files?.[0];if(!blob)return;const id=++revision;clearSelection();try{await load(blob,blob.name,id)}catch(e){failure(e,id)}});
sample.addEventListener('click',async()=>{const id=++revision;clearSelection();status.textContent='Opening the sample…';try{const r=await fetch('./sample-photo.jpg');if(!r.ok)throw new Error('Sample unavailable. Try a JPEG from your device.');await load(await r.blob(),'Demo photo · fictional location tag',id)}catch(e){failure(e,id)}});
clean.addEventListener('click',async()=>{
  const id=revision;clean.disabled=true;
  try {
    const c=document.createElement('canvas');
    c.width=img.naturalWidth;c.height=img.naturalHeight;
    const ctx=c.getContext('2d');if(!ctx)throw new Error('This browser could not create a clean copy.');
    ctx.drawImage(img,0,0);
    const copy=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.92));
    if(id!==revision) return;
    if(!copy)throw new Error('This browser could not encode a JPEG copy.');
    const data=inspect(await copy.arrayBuffer());if(id!==revision) return;
    if(Object.values(data).some(Boolean)) throw new Error('The output still has a metadata block this Lab recognizes. No file exported.');
    revoke(output);output=URL.createObjectURL(copy);download.href=output;download.hidden=false;
    rows(q('result-meta'),data,'New JPEG');status.textContent='Ready: original metadata blocks were not detected in the new copy.';
  } catch(e){if(id===revision)status.textContent=e.message}
  finally{if(id===revision)clean.disabled=false}
});
window.addEventListener('pagehide',event=>{if(!event.persisted){revoke(original);revoke(output)}});

'use strict';
const q = id => document.getElementById(id);
const status = q('status'), file = q('file'), sample = q('sample'), clean = q('clean'), img = q('original'), download = q('download');
const limit = 15 * 1024 * 1024, maxPixels = 32000000, maxSide = 16384;
let original, output, revision = 0;
const revoke = value => { if (value) URL.revokeObjectURL(value); };
// Parse the JPEG stream before exposing the file to the browser decoder.
 // Standard single-frame, 8-bit DCT JPEGs (baseline, extended and progressive)
 // only: reject ambiguous dimensions, unsupported frame types, over-budget
 // allocations and malformed segment structure without decoding image pixels.
function assertDimensions(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1)
    throw new Error('This JPEG does not declare a supported image size.');
  if (width > maxSide || height > maxSide || width * height > maxPixels)
    throw new Error('Choose a photo up to 32 megapixels and 16,384 pixels per side.');
}
function inspect(buffer) {
  const v = new DataView(buffer), bytes = new Uint8Array(buffer), size = v.byteLength;
  if (size < 4 || v.getUint16(0) !== 0xffd8) throw new Error('Choose a valid JPEG photo.');
  const seen = {exif:false,gps:false,xmp:false,iptc:false,comment:false};
  const supportedFrames = new Set([0xc0,0xc1,0xc2]);
  const frameMarkers = new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
  let p = 2, width = 0, height = 0, components = 0, scanning = false, foundScan = false, ended = false;
  const malformed = () => { throw new Error('That JPEG is incomplete or has unsupported marker structure.'); };
  const label = (start,end) => new TextDecoder().decode(bytes.subarray(start,Math.min(start+64,end)));
  while (p < size) {
    if (scanning) {
      // Entropy-coded scans contain byte-stuffed FF00 and restart markers.
      // Walk to the next true marker so APP/COM blocks between progressive
      // scans are inspected too.
      while (p < size && bytes[p] !== 0xff) p++;
      if (p >= size) malformed();
    } else if (bytes[p] !== 0xff) malformed();
    while (p < size && bytes[p] === 0xff) p++;
    if (p >= size) malformed();
    const marker = bytes[p++];
    if (scanning && (marker === 0 || (marker >= 0xd0 && marker <= 0xd7))) continue;
    if (scanning) scanning = false;
    if (marker === 0 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) malformed();
    if (marker === 0xd9) {
      if (!foundScan || !width || !height) malformed();
      // Standard single JPEG: allow only zero padding, no hidden concatenated
      // image or unknown trailing payload.
      while (p < size && bytes[p] === 0) p++;
      if (p !== size) malformed();
      ended = true;
      break;
    }
    if (marker === 0x01) continue; // TEM marker has no segment length.
    if (p + 2 > size) malformed();
    const n = v.getUint16(p), start = p + 2, end = p + n;
    if (n < 2 || end > size) malformed();
    if (frameMarkers.has(marker)) {
      if (!supportedFrames.has(marker) || width || foundScan || n < 8 || bytes[start] !== 8)
        throw new Error('Choose a standard single-frame 8-bit JPEG photo.');
      height = v.getUint16(start + 1);
      width = v.getUint16(start + 3);
      components = bytes[start + 5];
      assertDimensions(width,height);
      if (![1,3,4].includes(components) || n !== 8 + 3 * components) malformed();
      const componentIds = new Set();
      for (let i=0; i<components; i++) {
        const at = start + 6 + 3*i, id = bytes[at], sampling = bytes[at+1];
        if (componentIds.has(id) || !(sampling>>4) || (sampling>>4)>4 || !(sampling&15) || (sampling&15)>4) malformed();
        componentIds.add(id);
      }
    } else if (marker === 0xdc || marker === 0xde || marker === 0xdf || marker === 0xc8) {
      // DNL, DHP and EXP can defer dimensions or introduce additional frames;
      // JPEG extensions are outside this simple Lab's supported format.
      throw new Error('This JPEG uses unsupported dimensions or multiple frames.');
    } else if (marker === 0xda) {
      if (!width || n < 6) malformed();
      const scanComponents = bytes[start];
      if (scanComponents < 1 || scanComponents > components || n !== 6 + 2 * scanComponents) malformed();
      foundScan = scanning = true;
    } else if (marker === 0xed) seen.iptc=true;
    else if (marker === 0xfe) seen.comment=true;
    else if (marker === 0xe1) {
      const prefix=label(start,end);
      if(prefix.startsWith('http://ns.adobe.com/')) seen.xmp=true;
      if(prefix.startsWith('Exif\0\0')) {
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
  if (!ended || !foundScan) malformed();
  return {width,height,metadata:seen};
}
function rows(target, data, label) {
  const meta = data.metadata;
  target.replaceChildren();
  for (const [name,value] of Object.entries({'Source':label,'JPEG frame':`${data.width} × ${data.height}`,'EXIF':meta.exif,'GPS tags':meta.gps,'XMP':meta.xmp,'APP13 (may contain IPTC)':meta.iptc,'JPEG comment':meta.comment})) {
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
  assertDimensions(img.naturalWidth,img.naturalHeight);
  img.hidden=false;rows(q('source-meta'),data,label);clean.disabled=false;
  status.textContent=data.metadata.gps?'GPS tags found in the original.':'No EXIF GPS directory detected.';
}
function failure(error,id){if(id!==revision)return;clearSelection();status.textContent=error.message||'That JPEG could not be opened.';}
file.addEventListener('change',async()=>{const blob=file.files?.[0];if(!blob)return;const id=++revision;clearSelection();try{await load(blob,blob.name,id)}catch(e){failure(e,id)}});
sample.addEventListener('click',async()=>{const id=++revision;clearSelection();status.textContent='Opening the sample…';try{const r=await fetch('./sample-photo.jpg');if(!r.ok)throw new Error('Sample unavailable. Try a JPEG from your device.');await load(await r.blob(),'Demo photo · fictional location tag',id)}catch(e){failure(e,id)}});
clean.addEventListener('click',async()=>{
  const id=revision;clean.disabled=true;
  revoke(output);output=undefined;download.hidden=true;download.removeAttribute('href');q('result-meta').replaceChildren();
  try {
    const c=document.createElement('canvas');
    c.width=img.naturalWidth;c.height=img.naturalHeight;
    const ctx=c.getContext('2d');if(!ctx)throw new Error('This browser could not create a clean copy.');
    ctx.drawImage(img,0,0);
    const copy=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.92));
    if(id!==revision) return;
    if(!copy)throw new Error('This browser could not encode a JPEG copy.');
    const data=inspect(await copy.arrayBuffer());if(id!==revision) return;
    if(Object.values(data.metadata).some(Boolean)) throw new Error('The output still has a metadata block this Lab recognizes. No file exported.');
    revoke(output);output=URL.createObjectURL(copy);download.href=output;download.hidden=false;
    rows(q('result-meta'),data,'New JPEG');status.textContent='Ready: EXIF, GPS, XMP, APP13 and comments were not detected in the new copy.';
  } catch(e){if(id===revision)status.textContent=e.message}
  finally{if(id===revision)clean.disabled=false}
});
window.addEventListener('pagehide',event=>{if(!event.persisted){revoke(original);revoke(output)}});

// A direct visit to the Lab can install/update the same first-party offline shell.
if ('serviceWorker' in navigator && document.currentScript?.src) {
  const sw = new URL('../sw.js', document.currentScript.src);
  navigator.serviceWorker.register(sw, {updateViaCache:'none'}).catch(()=>{});
}

/* Learn With Hatty shell v9. Cache only first-party shell files. */
const CACHE_NAME='hatty-shell-v9';
const STATIC_ASSETS=['./','index.html','privacy-policy.html','terms.html','favicon.png','favicon.ico','apple-touch-icon.png','grey-hat-nb.png','manifest.json','icon-512.png','hatty-ecosystem.css?v=9','hatty-ecosystem.js?v=9','space_assets/three.min.js','labs/photo-metadata.html','labs/photo-metadata.css','labs/photo-metadata.js','labs/sample-photo.jpg'];
const paths=new Set(STATIC_ASSETS.map(p=>new URL(p,self.registration.scope).href));
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(STATIC_ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('hatty-shell-')&&key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin||req.headers.has('range'))return;
 // Do not cache arbitrary URLs, large video/audio, third-party scripts, or errors.
 if(req.mode!=='navigate'&&!paths.has(url.href))return;
 event.respondWith((async()=>{
  try{
   const response=await fetch(req,{cache:'no-cache'});
   if(response.ok&&paths.has(url.href)){
    const cache=await caches.open(CACHE_NAME);
    try{await cache.put(req,response.clone());}catch(_){}
   }
   return response;
  }catch(_){
   const cached=await caches.open(CACHE_NAME).then(c=>c.match(req));
   if(cached)return cached;
   if(req.mode==='navigate'&&(url.pathname===new URL('./',self.registration.scope).pathname||url.pathname===new URL('index.html',self.registration.scope).pathname)){
    const home=await caches.open(CACHE_NAME).then(c=>c.match('index.html'));if(home)return home;
   }
   return new Response('This page is unavailable offline.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
  }
 })());
});

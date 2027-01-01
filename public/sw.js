const CACHE='move-pcm-shell-v2';
async function rememberShell(response){
 if(!response.ok)return;
 const cache=await caches.open(CACHE);
 const html=await response.clone().text();
 const assets=[...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(x=>x[1]))];
 if(!assets.length)return;
 for(const asset of assets){
  if(!await cache.match(asset)){
   const r=await fetch(asset,{cache:'reload'});
   if(!r.ok)throw Error('Asset unavailable');
   await cache.put(asset,r);
  }
 }
 await cache.put('/',response.clone());
}
self.addEventListener('install',event=>{event.waitUntil((async()=>{const r=await fetch('/',{cache:'reload'});if(!r.ok)throw Error('Shell unavailable');await rememberShell(r)})())});
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin)return;
 // Propostas abre num quadro dentro do PCM: sem rede, a tela inicial não pode entrar no lugar dela.
 if(url.pathname.startsWith('/propostas'))return;
 if(request.mode==='navigate'){
  event.respondWith((async()=>{
   try{const r=await fetch(request,{cache:'no-store'});if(!r.ok)throw Error('Shell unavailable');try{await rememberShell(r)}catch{}return r}
   catch{return await (await caches.open(CACHE)).match('/')||await caches.match('/')||Response.error()}
  })());return;
 }
 if(url.pathname.startsWith('/logo-')){event.respondWith((async()=>{const c=await caches.open(CACHE);try{const r=await fetch(request);if(r.ok)await c.put(request,r.clone());return r}catch{return await c.match(request)||Response.error()}})());return}
 if(url.pathname.startsWith('/assets/'))event.respondWith((async()=>{const cached=await caches.match(request);if(cached)return cached;const r=await fetch(request);if(r.ok)await (await caches.open(CACHE)).put(request,r.clone());return r})());
});

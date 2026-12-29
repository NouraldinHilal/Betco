/* Betco app: works offline with the last copy it saw; always tries the network first so updates show right away. */
const C='betco-v3';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['./','index.html','manifest.webmanifest','icon-192.png']).catch(()=>{})))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return; /* GitHub API, fonts: straight to the network */
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp))}return r})
    .catch(()=>caches.match(e.request).then(r=>r||caches.match(e.request,{ignoreSearch:true})).then(r=>r||caches.match('index.html'))));
});

/* the owner's notifications */
self.addEventListener('push',e=>{let m={};try{m=e.data.json()}catch(x){}
  e.waitUntil(self.registration.showNotification(m.title||'Betco',{body:m.body||'',tag:m.tag,renotify:!!m.tag,icon:'icon-192.png',badge:'icon-192.png',dir:'rtl',lang:'ar',data:m.url||'./'}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const u=new URL(e.notification.data||'./',self.registration.scope),dev=u.hash==='#dev';
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(L=>{const c=L.find(c=>c.url.startsWith(self.registration.scope));
    if(!c)return self.clients.openWindow(u.href);if(dev)c.postMessage('dev');if(u.hash==='#sch')c.postMessage('sch');return c.focus()}))});

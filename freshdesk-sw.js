/* FreshDesk PWA V6 — cache only the static shell, never Supabase data. */
const VERSION='freshdesk-portal-v3.6.1';
const SHELL=[
 './',
 './index.html',
 './brand-fresh.svg',
 './manifest.webmanifest',
 './config.js',
 './hub/index.html',
 './hub/preparation.html',
 './hub/logo-city.svg',
 './hub/portal-motion.css?v=1.0.0',
 './freshdesk-v5.css?v=6.0.0',
 './freshdesk-mobile.css?v=6.0.0',
 './freshdesk-stock.css?v=3.3.0',
 './freshdesk-insights.css?v=3.0.0',
 './freshdesk-rayon.css?v=3.3.0',
 './freshdesk-polish.css?v=3.0.1',
 './freshdesk-navigation.css?v=3.6.0',
 './freshdesk-navigation.js?v=3.6.1',
 './freshdesk-ui.js?v=3.5.0',
 './freshdesk-orders.js?v=3.4.1',
 './freshdesk-deliveries.js?v=3.4.1',
 './freshdesk-deliveries.css?v=3.4.0',
 './freshdesk-inventory.js?v=3.4.0',
 './freshdesk-analytics-core.js?v=1.0.1',
 './freshdesk-rayon-core.js?v=3.1.0',
 './freshdesk-v5.js?v=5.0.1',
 './freshdesk-mobile.js?v=3.0.0',
 './freshdesk-history.js?v=3.4.0',
 './freshdesk-stock.js?v=3.5.0',
 './freshdesk-insights.js?v=3.4.0',
 './freshdesk-rayon.js?v=3.5.1',
 './assets/catalogue.webp',
 './assets/commande.webp',
 './assets/manrope.woff2',
 './assets/produits.webp',
 './assets/rayon.webp',
 './assets/stock.webp'
];
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(VERSION).then(async cache=>{
  // Keep installation non-blocking when one resource is unavailable.
  await Promise.allSettled(SHELL.map(url=>cache.add(url)));
 }).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(
  keys.filter(key=>key.startsWith('freshdesk-')&&key!==VERSION).map(key=>caches.delete(key))
 )).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET')return;
 const url=new URL(request.url);
 if(url.origin!==self.location.origin)return;
 if(url.pathname.endsWith('/config.js')){event.respondWith(fetch(request,{cache:'no-cache'}).catch(()=>caches.match(request)));return}
 // The shell uses a network-first strategy to avoid outdated quantities.
 // All dynamic Supabase calls happen on a different origin and pass through.
 if(request.mode==='navigate'){
  const isPortal=url.pathname.startsWith('/hub/');
  event.respondWith(fetch(request,{cache:'no-cache'}).then(response=>{
   if(response.ok){
    const cacheKey=isPortal?request:'./index.html';
    caches.open(VERSION).then(c=>c.put(cacheKey,response.clone())).catch(()=>{});
   }
   return response;
  }).catch(async()=>{
   if(isPortal)return (await caches.match(request))||(await caches.match('./hub/index.html'))||Response.error();
   return (await caches.match('./index.html'))||Response.error();
  }));
  return;
 }
 event.respondWith(caches.match(request).then(hit=>hit||fetch(request)));
});

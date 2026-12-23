/* FreshDesk · navigation partagée du catalogue, des commandes, du stock et du rayon.
   Seuls les noms des quatre rubriques figurent dans les liens et dans l'historique. */
(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const routes={
  catalog:{label:'Catalogue',hash:'catalogue',panel:'fle-catalogue',search:'le catalogue'},
  order:{label:'Commande',hash:'commande',panel:'fle-catalogue',search:'la commande'},
  stock:{label:'Stock',hash:'stock',panel:'fleStockPanel',search:'le stock'},
  rayon:{label:'Rayon',hash:'rayon',panel:'fleRayonPanel',search:'le rayon'}
 };
 const names=Object.keys(routes),handlers=new Map(),positions=new Map(),details=new Map();
 const mobile=matchMedia('(max-width:900px)'),limited=matchMedia('(prefers-reduced-motion: reduce)');
 const fromHash=()=>names.find(key=>routes[key].hash===location.hash.slice(1).toLowerCase())||'catalog';
 const target=b=>b.dataset.view||(b.hasAttribute('data-stock-open')?'stock':'rayon');
 const destinations='[data-view],[data-stock-open],[data-rayon-open]';
 const views=()=>document.querySelectorAll(destinations);
 const register=(name,hooks)=>handlers.set(name,hooks);
 const mainTitle='FreshDesk · Ornano';
 let current='',day='',updatePending=false;
 const running=new Map(),ease='cubic-bezier(.2,.82,.22,1)';
 function play(node,frames,ms=220,delay=0){
  if(!node||limited.matches||!node.animate)return;
  running.get(node)?.cancel();
  const effect=node.animate(frames,{duration:ms,easing:ease,delay,fill:'backwards'});
  running.set(node,effect);
  effect.onfinish=effect.oncancel=()=>{if(running.get(node)===effect)running.delete(node)};
 }
 function stop(){
  for(const effect of running.values())effect.cancel();
  running.clear();
 }
 limited.addEventListener('change',stop);
 function reveal(node,dx=0,dy=7,ms=215,delay=0){
  if(!node||limited.matches||node.hidden)return;
  play(node,[{opacity:.59,translate:dx+'px '+dy+'px'},{opacity:1,translate:'0px 0px'}],ms,delay);
 }
 // Ne jamais déplacer une page entière. La recherche, le panier et la barre
 // de navigation doivent rester utilisables, même sur les longues listes.
 function enter(panel,direction){
  if(limited.matches)return;
  // Quand on restaure une liste, le déplacement ne peut pas dépasser
  // la marge libre à droite (11 px sur les plus petits écrans).
  const margin=mobile.matches?parseFloat(getComputedStyle($('mainContent')).paddingRight)||0:0;
  const x=direction*Math.min(margin,16),y=mobile.matches?0:direction*14;
  const hero=panel.querySelector('.page-hero,.rayon-heading');
  reveal(hero,x,y,245);
  reveal(hero?.querySelector('.illustration'),x*.65,5,320);
  reveal(panel.querySelector('.search-strip'),0,4,185);
  for(const el of panel.querySelectorAll('#fleDaily,#deliveryPanel,.catalog-display,.fle-stock-stats')){
   if(!el.hidden)reveal(el,x*.65,y*.65,220,16);
  }
  reveal(results(),x*.65,y*.65,225,22);
 }
 function results(){
  if(current==='stock')return $('fleStockRows');
  if(current==='rayon'){
   // Animer le repère de la vue. Les cases et les commandes de l'étagère
   // gardent des coordonnées fixes pour le toucher et le glisser-déposer.
   if(!$('rayonFocus').hidden)return $('rayonFocusTitle');
   if(!$('rayonOverview').hidden)return $('rayonIsland');
   return $('rayonBoard').querySelector('.rayon-results-head,.whole-head');
  }
  if(!$('empty').classList.contains('hidden'))return $('empty');
  return $('tableView').classList.contains('hidden')?$('alternateView'):$('tableView');
 }
 function header(){
  if(!current)return;
  const page=routes[current],extra=details.get(current)||'';
  const label=page.label+(extra?' · '+extra:'');
  if($('currentPage').textContent!==page.label){
   $('currentPage').textContent=page.label;
   reveal($('currentPage'),0,5,175);
  }
  const context=$('currentDetail');
  if(context.textContent!==extra){
   context.textContent=extra;
   context.hidden=!extra;
   if(extra)reveal(context,0,4,170);
  }
  $('currentLocation').title=label;
  $('fleMoreContext').textContent=label;
  const search=$('fleMobileSearch'),print=$('fleMobilePrint');
  search.disabled=current==='rayon'&&extra==='Placement';
  search.querySelector('span').textContent='Rechercher dans '+page.search;
  search.setAttribute('aria-label',search.querySelector('span').textContent);
  print.querySelector('span').textContent=current==='catalog'?'Imprimer le catalogue':'Imprimer la commande';
  print.setAttribute('aria-label',print.querySelector('span').textContent);
  document.title=label+' · '+mainTitle;
  compact();
 }
 function compact(){
  if(!current)return;
  // Le titre du bandeau prend le relais quand celui de la page disparaît.
  const heading=$(routes[current].panel).querySelector('h1');
  const scrolled=heading.getBoundingClientRect().bottom<=document.querySelector('.top').offsetHeight;
  $('currentLocation').classList.toggle('is-pinned',scrolled);
 }
 function detail(key,text){
  if(details.get(key)===text)return;
  details.set(key,text);
  if(current===key){header();requestAnimationFrame(compact)}
 }
 function links(name,previous){
  const buttons=views();
  for(const b of buttons){
   const key=target(b),selected=key===name;
   if(selected&&previous&&previous!==name){
    const from=[...b.parentElement.querySelectorAll(destinations)].find(el=>target(el)===previous);
    if(from){
     b.style.setProperty('--from-x',(from.offsetLeft-b.offsetLeft)+'px');
     b.style.setProperty('--from-y',(from.offsetTop-b.offsetTop)+'px');
    }
   }
   b.setAttribute('aria-controls',routes[key].panel);
   b.classList.toggle('active',selected);
   if(selected)b.setAttribute('aria-current','page');
   else b.removeAttribute('aria-current');
  }
 }
 function remember(){
  if(!current)return;
  const entry={y:scrollY,x:$('tableView').scrollLeft};
  // Préserver le produit visible même si le bandeau change de hauteur.
  if(scrollY>140&&current!=='rayon'){
   const panel=$(routes[current].panel),bottom=panel.querySelector('.search-strip').getBoundingClientRect().bottom;
   const node=[...panel.querySelectorAll('[data-product-sheet],[data-insights-open]')].find(el=>{
    const rect=el.getBoundingClientRect();
    return rect.bottom>bottom&&rect.top<innerHeight;
   });
   if(node){
    entry.id=node.dataset.productSheet||node.dataset.insightsOpen;
    entry.offset=node.getBoundingClientRect().top-bottom;
   }
  }
  positions.set(current,entry);
 }
 function restore(panel,entry){
  if(current==='order'||current==='catalog')$('tableView').scrollLeft=entry?.x||0;
  let y=entry?.y||0;
  window.scrollTo({top:y,behavior:'instant'});
  if(!entry?.id)return;
  const node=panel.querySelector('[data-product-sheet="'+CSS.escape(entry.id)+'"],[data-insights-open="'+CSS.escape(entry.id)+'"]');
  if(!node)return;
  const delta=node.getBoundingClientRect().top-panel.querySelector('.search-strip').getBoundingClientRect().bottom-entry.offset;
  if(Math.abs(delta)>1)window.scrollBy({top:delta,behavior:'instant'});
 }
 // Les raccourcis métier restent synchrones. Pour une sélection dans le
 // menu, le navigateur peut fondre uniquement le contenu entre les barres.
 let switching=null;
 const root=document.documentElement;
 function interrupt(){
  const pending=switching;
  if(!pending)return;
  switching=null;
  delete root.dataset.fleShift;
  pending.transition.skipTransition();
 }
 function go(name,options={}){
  interrupt();
  showPage(name,options);
 }
 function selectPage(name){
  // Une liste défilée peut changer de plusieurs milliers de pixels entre
  // les vues. Garder alors ses coordonnées réelles et animer ses repères.
  if(!current||name===current||limited.matches||!document.startViewTransition||
     scrollY>0||positions.get(name)?.y>0||
     document.hidden||document.querySelector('dialog[open],.overlay:not(.hidden)')){
   go(name);return;
  }
  // Une deuxième destination doit toujours l'emporter sur la première,
  // même si le navigateur n'a pas encore pris la première image.
  if(switching){go(name);return}
  const move={name};
  switching=move;
  root.dataset.fleShift=names.indexOf(name)>names.indexOf(current)?'next':'previous';
  try{
   move.transition=document.startViewTransition(()=>{
    if(switching===move)showPage(name,{snapshot:true});
   });
  }catch{
   switching=null;delete root.dataset.fleShift;
   showPage(name);return;
  }
  move.transition.ready.catch(()=>{}); // Transition interrompue, onglet masqué.
  const finish=()=>{
   if(switching!==move)return;
   switching=null;
   delete root.dataset.fleShift;
  };
  move.transition.finished.then(finish,finish);
 }
 limited.addEventListener('change',()=>{
  if(limited.matches&&switching){
   const next=switching.name;
   interrupt();
   if(current!==next)showPage(next);
  }
 });
 window.addEventListener('pagehide',interrupt);
 window.addEventListener('pageswap',e=>{
  if(limited.matches||document.querySelector('dialog[open],.overlay:not(.hidden)'))e.viewTransition?.skipTransition();
 });
 function showPage(name,{top=false,historyStep=false,snapshot=false}={}){
  if(!handlers.has(name))return;
  const old=current,again=name===old;
  stop();
  if(again){
   handlers.get(name).home?.();
   window.scrollTo({top:0,behavior:'instant'});
   compact();
   reveal($(routes[name].panel).querySelector('h1'),0,-5);
   return;
  }
  handlers.get(old)?.hide?.();
  remember();
  current=name;
  document.body.dataset.page=name;
  document.body.classList.toggle('fle-stock-mode',name==='stock');
  document.body.classList.toggle('fle-rayon-mode',name==='rayon');
  links(name,old);
  handlers.get(name).show();
  const page=routes[name],panel=$(page.panel);
  restore(panel,top?null:positions.get(name));
  header();
  if(!historyStep&&fromHash()!==name){
   try{history.pushState(null,'','#'+page.hash)}catch{}
  }
  if(!old){
   reveal(panel.querySelector('.page-hero,.rayon-heading'),0,10,290);
   reveal(panel.querySelector('.search-strip'),0,5,220,18);
   return;
  }
  const bar=document.activeElement?.closest('.side,.fle-mobile-nav');
  if(!document.querySelector('dialog[open],.overlay:not(.hidden)')){
   const focus=bar?.querySelector('[aria-current=page]')||$('mainContent');
   focus.focus({preventScroll:true});
  }
  $('navigationStatus').textContent=$('currentLocation').title;
  if(!snapshot)enter(panel,Math.sign(names.indexOf(name)-names.indexOf(old)));
 }
 window.FreshDeskNavigation=Object.freeze({register,go,detail});

 // Les fiches et les filtres restent dans leur rubrique.
 function listenToSections(){
  const tabs=[...document.querySelectorAll('[data-insights-tab]')];
  const body=$('fleInsightsBody');
  body.setAttribute('role','tabpanel');
  function selectTab(selected){
   for(const tab of tabs)tab.tabIndex=tab===selected?0:-1;
   body.setAttribute('aria-labelledby',selected.id);
  }
  for(const [index,b] of tabs.entries()){
   b.id='insight-'+b.dataset.insightsTab;b.setAttribute('aria-controls',body.id);
   b.addEventListener('keydown',e=>{
    const n=({Home:0,End:tabs.length-1,ArrowRight:(index+1)%tabs.length,ArrowLeft:(index+tabs.length-1)%tabs.length})[e.key];
    if(!Number.isInteger(n))return;
    e.preventDefault();tabs[n].focus({preventScroll:true});tabs[n].click();
   });
  }
  const groups=[
   ['[data-insights-tab]',()=>body],
   ['.rayon-detail-nav [data-section]',b=>$(b.getAttribute('aria-controls'))],
   ['[data-layout]',results],['[data-category]',results],
   ['[data-inventory]',results],['[data-rayon-zoom]',results],
   ['[data-pick-face]',results],['.rayon-views button',results],
   ['[data-history-id]',()=>document.querySelector('.fle-history-detail')]
  ];
  document.addEventListener('click',e=>{
   const b=e.target.closest('button');
   if(!b||b.disabled)return;
   const page=current;
   function afterClick(fn){requestAnimationFrame(()=>{if(current===page)fn()})}
   for(const [selector,area] of groups){
    if(!b.matches(selector))continue;
    const siblings=[...b.parentElement.querySelectorAll(selector)];
    const prior=siblings.findIndex(el=>el.matches('[aria-selected=true],[aria-pressed=true],.selected'));
    const direction=Math.sign(siblings.indexOf(b)-prior);
    afterClick(()=>{
     if(b.hasAttribute('data-insights-tab'))selectTab(b);
     if(direction||b.hasAttribute('data-inventory'))reveal(area(b),direction*9,2,185);
    });
    break;
   }
   if(b.matches('#rayonFocusBack,.whole-detail,.island-face-head,#islandFridge,.locate,#rayonShowLow,#rayonClearHits,#cancelPlacement,#rayonPlaceVisually')){
    afterClick(()=>reveal(results(),b.id==='rayonFocusBack'?-10:10,0));
   }
   if(b.matches('[data-jump],.scene-line')){
    afterClick(()=>{
     const section=$('rayonBoard').querySelector('.whole-face[data-overview-zone="'+CSS.escape(b.dataset.jump||'')+'"]');
     reveal(section?.querySelector('.whole-head')||$('rayonBoard').querySelector('.targeted'),0,5);
    });
   }
   if(b.matches('#flePendingToggle,#batchFill,#fleStockReset,#clearFilters,#resetResults')){
    afterClick(()=>reveal(results(),0,6));
   }
  },true);
  document.addEventListener('change',e=>{
   if(e.target.matches('#catalogFilters select,.fle-stock-filters select,#sortProducts,#rayonFilters select')){
    reveal(results(),0,6,170);
   }
   if(e.target.id==='fleInsightsRange')reveal(body,0,6,170);
  });
  const activated=new MutationObserver(records=>{
   for(const {target:d} of records){
    const button=$('fleMobileMore');
    if(d.id==='fleMoreDialog')button.setAttribute('aria-expanded',String(d.open));
    if(!d.open)continue;
    if(d.id==='fleInsightsDialog')selectTab(tabs.find(b=>b.getAttribute('aria-selected')==='true')||tabs[0]);
    if(d.id==='fleMoreDialog'){
     for(const [i,action] of d.querySelectorAll('.fle-more-actions>*').entries()){
      reveal(action,0,8,190,20+i*14);
     }
    }
   }
  });
  for(const d of document.querySelectorAll('dialog'))activated.observe(d,{attributes:true,attributeFilter:['open']});
 }
 window.addEventListener('fle:state',e=>{
  const next=e.detail?.orderDay||'';
  if(next===day)return;
  const before=day;day=next;
  positions.delete('order');
  detail('order',day?window.FreshDeskOrders.label(day,true):'');
  if(!current)return;
  const name=window.FreshDeskOrders.label(day);
  $('navigationStatus').textContent=day?'Livraison · '+name:'Commande sans date';
  if(current==='order'){
   reveal(results(),day>before?10:-10,0);
   reveal($('viewSub'),0,4);
  }else if(current==='stock'||current==='catalog')reveal(results(),0,4,170);
 });
 function init(){
  if('scrollRestoration' in history)history.scrollRestoration='manual';
  for(const b of views())b.addEventListener('click',event=>{
   if(event.isTrusted&&b.closest('.side,.fle-mobile-nav'))selectPage(target(b));
   else go(target(b));
  });
  // Un nouveau geste (recherche, ajustement, défilement) garde la priorité.
  document.addEventListener('pointerdown',()=>{
   if(switching&&switching.name===current)interrupt();
  },{passive:true,capture:true});
  window.addEventListener('wheel',()=>{
   if(switching&&switching.name===current)interrupt();
  },{passive:true});
  listenToSections();
  const back=()=>{
   const page=fromHash();
   interrupt();
   if(page!==current)go(page,{historyStep:true});
  };
  window.addEventListener('popstate',back);
  window.addEventListener('hashchange',back);
  window.addEventListener('resize',compact);
  window.addEventListener('scroll',()=>{
   if(updatePending)return;
   updatePending=true;
   requestAnimationFrame(()=>{updatePending=false;compact()});
  },{passive:true});
  go(fromHash(),{historyStep:true});
 }
 window.addEventListener('DOMContentLoaded',init,{once:true});
})();

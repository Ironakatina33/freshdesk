/* Shared interface. The catalogue remains the only owner of store data. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const paths={
 leaf:'M4 20 15 9M6 17c-4-9 3-12 14-14 0 11-2 18-14 14Z',
 grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 bag:'M4 7h16l1 14H3L4 7Z M8 9V6a4 4 0 0 1 8 0v3',
 stock:'m3 7 9-5 9 5v10l-9 5-9-5V7Zm0 0 9 5 9-5m-9 5v10M7.5 4.5l9 5',
 shelf:'M3 4h18v16H3zM3 12h18 M9 4v8m5 0v8',
 print:'M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6zM17 11.5h1',
 history:'M3 4v5h5m-5 0a9.5 9.5 0 1 1 1 8 M12 7v5l3 2',
 download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
 upload:'M12 15V3m-5 5 5-5 5 5M4 16v4h16v-4',
 home:'M3 10 12 3l9 7v11h-7v-7h-4v7H3z',
 refresh:'M20 5v5h-5M4 19v-5h5M4 9a8.4 8.4 0 0 1 16 1M20 15a8.4 8.4 0 0 1-16-1',
 lock:'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Zm2 0V7a4 4 0 0 1 8 0v3m-4 5v2',
 unlock:'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Zm2 0V7a4 4 0 0 1 8-1m-4 9v2',
 moon:'M20.7 14A9 9 0 0 1 10 3.3 9 9 0 1 0 20.7 14Z',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.5 1.5m11.2 11.2 1.5 1.5M4.9 19.1l1.5-1.5M17.6 6.4l1.5-1.5',
 search:'M18 10.5A7.5 7.5 0 1 1 3 10.5a7.5 7.5 0 1 1 15 0Zm-2.2 5.3L21 21',
 filter:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm6 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
 table:'M3 4h18v16H3zM3 9h18M3 14h18M10 9v11',
 list:'M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',close:'m6 6 12 12M18 6 6 18',
 edit:'m4 16 12-12a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20l-5 1zM14 6l4 4',
 chart:'M5 20v-6m7 6V4m7 16V9',
 check:'m4 12 5 5L20 6',sort:'M4 6h16M4 12h11M4 18h6',
 phone:'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Zm4 17h2',
 pin:'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 0 1 14 0ZM14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
 trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7'
};
const icon=name=>`<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
const produceNames=[
 [/pomme de terre|\bpdt\b|patate/,20],[/tomat|\btmt\b/,18],[/banan/,1],[/poireau/,34],[/poire/,2],[/pomm/,0],
 [/orange|clementin|mandarin|pamplemou|pomelo|satsuma/,3],[/citron|lime/,4],[/raisin/,5],
 [/peche|nectarine|abricot|kaki|brugnon/,6],[/fraise/,7],[/myrtill|cassis|mure/,8],[/frambois|groseille/,9],
 [/kiwi/,10],[/ananas/,11],[/avocat/,12],[/mangue|papay/,13],[/melon/,14],[/pasteque/,15],[/prune|quetsche|figue/,16],[/cerise/,17],
 [/carott|panais/,19],[/laitue|salade|batavia|mache|chene|chou vert|chou blanc|scarole|iceberg|endive/,21],
 [/brocoli/,22],[/chou.fleur/,23],[/courgette/,24],[/aubergin/,25],[/poivron|piment/,26],[/concombre/,27],
 [/potiron|potimarron|butternut|courge/,28],[/oignon|echalote/,29],[/\bail\b/,30],[/champignon|pleurot/,31],
 [/radis|betterave/,32],[/persil|menthe|coriandre|aneth|basilic|epinard|ciboulette|roquette/,33],[/haricot|pois|asperge/,35]
];
function art(p){
 const name=window.FreshDeskRayon.searchText(p.name);
 const index=produceNames.find(([rule])=>rule.test(name))?.[1];
 if(index===undefined)return `<span class="produce generic" aria-hidden="true">${icon('leaf')}</span>`;
 return `<span aria-hidden="true" class="produce item-${index}" style="--x:${index%6*20}%;--y:${Math.floor(index/6)*20}%"></span>`;
}
const count=(n,label)=>n+' '+label+(n>1?'s':'');
function init(){
 document.querySelectorAll('[data-icon]').forEach(node=>!node.querySelector('.ui-icon')&&node.insertAdjacentHTML('afterbegin',icon(node.dataset.icon)));
 for(const [selector,name,title] of [['.side [data-stock-open]','stock','Stock'],['.side [data-rayon-open]','shelf','Rayon']]){
  const el=document.querySelector(selector);if(el)el.innerHTML=icon(name)+title;
 }
 // Shorter placeholders fit beside both controls without truncation.
 const narrow=window.matchMedia('(max-width:374px)');
 const setHint=()=>{$('search').placeholder=narrow.matches?'Rechercher…':'Rechercher un produit'};
 narrow.addEventListener('change',setHint);setHint();
 const bar=$('fleThemeBtn');
 function refreshTheme(){bar.innerHTML=icon(document.documentElement.dataset.fleTheme==='dark'?'sun':'moon')}
 refreshTheme(); bar.addEventListener('click',()=>queueMicrotask(refreshTheme));
 $('fleInstall')?.addEventListener('click',()=>$('fleMoreDialog').close(),true);
 const activeSearch=()=>document.body.classList.contains('fle-stock-mode')?$('fleStockSearch'):document.body.classList.contains('fle-rayon-mode')?$('fleRayonSearch'):$('search');
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
   if(document.querySelector('dialog[open]'))return;
   if(!$('editOverlay').classList.contains('hidden'))$('closeEdit').click();
   else if(!$('codeOverlay').classList.contains('hidden'))$('closeCode').click();
   return;
  }
  if(document.querySelector('dialog[open],.overlay:not(.hidden)')){
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k')e.stopImmediatePropagation();
    return;
   }
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'||e.key==='/'&&!e.target.matches('input,textarea,select,[contenteditable]')){
   e.preventDefault();e.stopImmediatePropagation();
   const input=activeSearch();input?.scrollIntoView({block:'center'});input?.focus({preventScroll:true});
  }
 },true);
 for(const id of ['editOverlay','codeOverlay']){
  const overlay=$(id);let previous,watcher;
  const shell=document.querySelector('.shell'),nav=document.querySelector('.fle-mobile-nav');
  const close=id==='editOverlay'?'closeEdit':'closeCode';
  new MutationObserver(()=>{
   watcher?.destroy();
   overlay.inert=overlay.classList.contains('hidden');
   if(!overlay.inert){
    previous=document.activeElement;
    shell.inert=nav.inert=true;
    if(window.CloseWatcher){
     watcher=new CloseWatcher();
     watcher.onclose=()=>$(close).click();
    }
    overlay.querySelector('.modal').scrollTop=0;
    (id==='codeOverlay'?$('codeInput'):$('productForm').elements.name).focus({preventScroll:true});
   }else{
    shell.inert=nav.inert=!!document.querySelector('.overlay:not(.hidden)');
    if(previous?.isConnected)previous.focus({preventScroll:true});
   }
  }).observe(overlay,{attributes:true,attributeFilter:['class']});
  overlay.addEventListener('keydown',e=>{
   if(e.key!=='Tab')return;
   const items=[...overlay.querySelectorAll('input,textarea,select,button')].filter(el=>!el.disabled&&el.getClientRects().length);
   const from=e.shiftKey?items[0]:items.at(-1),to=e.shiftKey?items.at(-1):items[0];
   if(e.target===from){e.preventDefault();to?.focus()}
  });
 }
 // Keep the search and bottom navigation usable throughout a long list.
 // A new search from a scrolled list always starts at its first result.
 for(const input of [$('search'),$('fleStockSearch'),$('fleRayonSearch')]){
  input.addEventListener('input',()=>{
   const strip=input.closest('.search-strip');
   const delta=strip.previousElementSibling.getBoundingClientRect().bottom-document.querySelector('.top').offsetHeight;
   if(delta<0)window.scrollBy({top:delta,behavior:'instant'});
  });
 }
 const top=$('backTop');
 const updateTop=()=>{top.hidden=window.scrollY<650};
 window.addEventListener('scroll',updateTop,{passive:true});updateTop();
 top.onclick=()=>window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 document.querySelectorAll('dialog').forEach(d=>{
  if(!d.hasAttribute('aria-label')&&!d.hasAttribute('aria-labelledby')&&d.querySelector('h2')?.id)d.setAttribute('aria-labelledby',d.querySelector('h2').id);
  new MutationObserver(()=>{if(d.open)d.scrollTop=0}).observe(d,{attributes:true,attributeFilter:['open']});
 });
}
window.FreshUI={icon,art,count};
document.addEventListener('DOMContentLoaded',init,{once:true});
})();

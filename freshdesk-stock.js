/* FreshDesk Stock v1 — extra UI; uses the existing PIN-guarded, versioned catalogue.
   This script never contacts Supabase directly or writes localStorage. */
(function(){
 'use strict';
 const $ = id => document.getElementById(id);
 const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let state = {products:[],admin:false,server:false,dirty:false,saving:false,conflict:false};
 let open = false, currentId = null;
 const byId = id => state.products.find(p=>p.id===id);
 const known = p => p.stock !== null && p.stock !== undefined && Number.isFinite(Number(p.stock));
 const shelfFill=p=>[0,25,75,100].includes(p.shelfFill)?p.shelfFill:null;
 const shelfLabel=p=>p.shelfFill===0?'Vide · 0 %':p.shelfFill===25?'Moins de 50 %':p.shelfFill===75?'50 à 99 %':p.shelfFill===100?'Plein · 100 %':'Non renseigné';
 const shelfHealthy=p=>[75,100].includes(shelfFill(p));
 const shelfMatch=(p,key)=>key==='all'||key==='unset'&&shelfFill(p)===null||
  key==='empty'&&shelfFill(p)===0||key==='low'&&shelfFill(p)===25||
  key==='mid'&&shelfFill(p)===75||key==='full'&&shelfFill(p)===100;
 // Réserve basse ne signifie pas rupture si le rayon est encore bien rempli.
 const low = p => known(p) && (Number(p.stock)===0 || (p.stockMin>0 && Number(p.stock)<=Number(p.stockMin)))&&!shelfHealthy(p);
 const date = value => {try{return inventory.label(value)}catch{return 'Date inconnue'}};
 const inventory=window.FreshDeskInventory;
 let currentDay,editBaseline;
 const baseline=p=>p&&JSON.stringify([p.stock,p.stockMin,p.unit,p.stockUpdatedAt,p.countedAt,p.status]);
 function countInfo(p,now){
  const at=inventory.read(p).countedAt;
  if(at&&Date.parse(at)<=+now)return 'Compté '+(inventory.day(at)===inventory.day(now)?inventory.label(at,now).replace('Aujourd’hui ',''):'le '+inventory.label(at,now));
  const legacy=p.stock!=null&&inventory.previousEvent(p,'Inventaire');
  return legacy&&Date.parse(legacy)<=+now?'Ancienne saisie · '+inventory.label(legacy,now):'Aucun comptage daté';
 }
 function showInventory(products,now){
  const daily=inventory.summary(products,now);
  currentDay=daily.today;
  const {pending,checked,completeAt,last,complete,total,legacy}=daily;
  $('fleStockTracked').textContent=checked.size+' / '+total;
  $('fleDailyBar').max=total||1;
  $('fleDailyBar').value=checked.size;
  $('fleLastComplete').textContent=completeAt?inventory.label(completeAt,now):'Aucun inventaire complet enregistré';
  $('fleLastCompleteTitle').hidden=!completeAt;
  const time=last&&inventory.label(last,now);
  $('fleLatestCount').textContent=last?'Dernier comptage · '+time.replace('Aujourd’hui à ',''):
    legacy?'Ancienne saisie · '+inventory.label(legacy,now):'';
  $('fleLatestCount').hidden=(!last&&!legacy)||(completeAt&&last&&inventory.label(completeAt,now)===time);
  const stale=navigator.onLine===false||$('syncDot')?.classList.contains('err');
  const message=state.conflict?'Conflit · comptages non synchronisés':
    !state.server?'Sur cet appareil uniquement':state.saving||state.dirty?'Synchronisation en attente…':stale?'Hors ligne · dernière copie disponible':'';
  $('fleInventorySync').textContent=message;
  $('fleInventorySync').hidden=!message;
  const action=$('flePendingToggle'),filter=$('fleStockFilter').value;
  const watching=filter==='pending'||filter==='checked';
  action.hidden=!total;
  const confirm=$('fleBatch');
  confirm.hidden=!pending.size;
  confirm.disabled=!!state.saving||!!state.conflict;
  const locked=state.server&&!state.admin;
  confirm.innerHTML=window.FreshUI.icon(locked?'lock':'check')+'Valider l’inventaire';
  action.setAttribute('aria-pressed',String(watching));
  action.textContent=watching?'Tout afficher':complete?'Tout vérifié':pending.size+' à vérifier';
  $('fleDaily').classList.toggle('is-done',complete);
  const reminder=$('fleOrderCheck');
  reminder.hidden=!total||!document.querySelector('.workspace.order-page');
  reminder.classList.toggle('is-done',complete);
  const title=complete?'Inventaire du jour complet':'Inventaire du jour · '+pending.size+' à vérifier';
  const caption=message||(complete&&completeAt&&inventory.day(completeAt)===daily.today?'Terminé à '+inventory.label(completeAt,now).replace('Aujourd’hui à ',''):
   !completeAt?'Aucun inventaire complet enregistré':'Dernier inventaire complet · '+inventory.label(completeAt,now));
  reminder.innerHTML=window.FreshUI.icon(complete?'check':'history')+'<span><strong>'+esc(title)+'</strong><small>'+esc(caption)+'</small></span><span aria-hidden="true">›</span>';
  return daily;
 }
 function inventoryFilter(mode){
  $('fleStockSearch').value='';
  document.querySelectorAll('.fle-stock-filters select').forEach(el=>{el.value='all'});
  $('fleStockFilter').value=mode;
  if(!open)$('fleStockTab').click();
  else render();
  const target=mode==='all'?$('fleDaily'):$('fleStockSearch').closest('.search-strip');
  target.scrollIntoView({block:'start',behavior:'instant'});
 }
 function updateDay(){
  if(!document.hidden&&currentDay!==inventory.day(new Date()))render();
 }

 function changeView(next){
  open=next;
  document.body.classList.toggle('fle-stock-mode',open);
  document.querySelectorAll('[data-stock-open]').forEach(el=>el.classList.toggle('active',open));
  if(open)document.querySelectorAll('.side [data-view],.fle-mobile-nav [data-view]').forEach(el=>el.classList.remove('active'));
  if(open)render()
 }
 function needAdmin(){
  if(state.server&&!state.admin){
   $('adminBtn')?.click();
   return false;
  }
  if(state.saving||state.conflict){alert('Attends la fin de la sauvegarde ou résous le conflit avant de modifier le stock.');return false}
  return true;
 }
 function render(){
  if(!$('fleStockPanel'))return;
  const products=state.products||[];
  const tracked=products.filter(known).length,alarms=products.filter(low).length;
  const unknown=products.length-tracked;
  const ordered=products.filter(p=>p.status==='active'&&Number(p.qty)>0);
  const now=new Date(),daily=showInventory(products,now);
  $('fleStockLow').textContent=String(alarms);
  $('fleStockUnknown').textContent=String(unknown);
  $('fleStockOrders').textContent=String(ordered.length);
  $('fleStockNotice').hidden=!!state.server;
  const groups=state.orderGroups||[],day=state.orderDay||'';
  $('stockDelivery').hidden=groups.length<2;
  window.FreshDeskDeliveries.choose($('stockDay'),groups,day);
  const receive=$('fleStockReceive');
  receive.textContent=day?'Réceptionner · '+window.FreshDeskOrders.label(day,true):'Réceptionner la commande';
  receive.hidden=!ordered.length||!!(state.server&&!state.admin);
  receive.disabled=!ordered.length || state.saving || state.conflict || (state.server&&!state.admin);
  receive.title=!ordered.length?'Aucune quantité commandée':state.server&&!state.admin?'Active la gestion pour réceptionner':'';
  const receiveOrder=$('fleStockReceiveOrder');
  if(receiveOrder){
   const isOrder=!!document.querySelector('.tabs [data-view="order"].active')&&!open;
   receiveOrder.hidden=!isOrder||(state.server&&!state.admin);
   receiveOrder.disabled=!ordered.length||state.saving||state.conflict;
  }
  const sentOrder=$('fleStockMarkSent');
  if(sentOrder){
   const inOrder=!!document.querySelector('.tabs [data-view="order"].active')&&!open;
   sentOrder.hidden=!inOrder||(state.server&&!state.admin);
   const already=ordered.filter(p=>p.analytics?.sentQty>0);
   sentOrder.disabled=already.length===ordered.length||state.saving||state.conflict;
   sentOrder.title=already.length===ordered.length&&ordered.length>0?'Commande déjà marquée envoyée':'Enregistre les quantités envoyées, sans contacter le fournisseur';
  }
  const cancel=$('fleStockCancelSent');
  if(cancel){
   const inOrder=!!document.querySelector('.tabs [data-view="order"].active')&&!open;
   cancel.hidden=!inOrder||(state.server&&!state.admin)||!products.some(p=>p.analytics?.sentQty>0);
   cancel.disabled=state.saving||state.conflict;
  }
  $('fleStockManageHint').hidden=!state.server||state.admin;
  if(!open)return;
  const q=window.FreshDeskRayon.searchText($('fleStockSearch').value);
  const category=$('fleStockCategoryFilter').value,status=$('fleStockStatusFilter').value;
  const filter=$('fleStockFilter').value,shelf=$('fleStockShelfFilter').value;
  document.querySelectorAll('[data-inventory]').forEach(button=>button.setAttribute('aria-pressed',String(filter===button.dataset.inventory)));
  const filtering=!!q||[category,status,filter,shelf].some(v=>v!=='all');
  $('fleStockReset').hidden=!filtering;
  const items=products.filter(p=>(category==='all'||category===p.category)&&(status==='all'||status===p.status))
    .filter(p=>!q||window.FreshDeskRayon.searchText(p.name+' '+p.category+' '+p.note).includes(q))
    .filter(p=>filter==='pending'?daily.pending.has(p.id):filter==='checked'?daily.checked.has(p.id):filter==='low'?low(p):filter==='unknown'?!known(p):filter==='ordered'?p.status==='active'&&p.qty>0:true)
    .filter(p=>shelfMatch(p,shelf))
    .sort((a,b)=>a.category.localeCompare(b.category,'fr')||a.name.localeCompare(b.name,'fr'));
  $('fleStockCount').textContent=items.length+' produit'+(items.length>1?'s':'')+(filtering?' sur '+products.length:'');
  $('fleStockRows').innerHTML=items.map(p=>{
   const isKnown=known(p),isLow=low(p);
   const countNow=filter==='pending'||!isKnown;
   const action=countNow?'Compter':'Ajuster';
   const info=countInfo(p,now);
   const remaining=isKnown?esc(p.stock)+' '+esc(p.unit):'À compter';
   const after=isKnown&&p.qty>0&&p.status==='active'?'Après réception : '+esc(Number(p.stock)+Number(p.qty))+' '+esc(p.unit):'';
   const badge=isLow?'<span class="fle-stock-alert">'+(p.shelfFill===0&&Number(p.stock)===0?'Rayon et réserve vides':Number(p.stock)===0?'Réserve vide':'Réserve basse')+'</span>':
    !isKnown?'':
    Number(p.stock)===0&&shelfHealthy(p)?'<span class="fle-stock-reserve-empty">Réserve vide · rayon rempli</span>':'';
   const shelfClass=p.shelfFill===0?'is-empty':p.shelfFill===25?'is-low':shelfHealthy(p)?'is-full':'is-unknown';
   const canSet=!state.server||state.admin;
   const shelfUI=canSet
     ?'<label class="fle-shelf-quick-label">Rayon <select data-shelf-set="'+esc(p.id)+'" aria-label="Remplissage du rayon pour '+esc(p.name)+'" '+(state.saving||state.conflict?'disabled':'')+'>'+
      '<option value="" '+(shelfFill(p)===null?'selected':'')+'>Inconnu</option>'+
      '<option value="0" '+(p.shelfFill===0?'selected':'')+'>Vide · 0 %</option>'+
      '<option value="25" '+(p.shelfFill===25?'selected':'')+'>&lt; 50 %</option>'+
      '<option value="75" '+(p.shelfFill===75?'selected':'')+'>50 à 99 %</option>'+
      '<option value="100" '+(p.shelfFill===100?'selected':'')+'>Plein</option>'+
      '</select></label>'
     :'<span class="fle-shelf-readonly">Rayon · '+esc(shelfLabel(p))+'</span>';
   return `<article class="fle-stock-item${isLow?' is-low':''}">
    <button type="button" class="fle-stock-product-link" data-insights-open="${esc(p.id)}">
     ${window.FreshUI.art(p)}<span>${esc(p.name)}<small>${esc(p.category)} · ${esc(p.unit)}${p.status==='paused'?' · <em>En pause</em>':''}${p.stockMin>0?' · Seuil '+esc(p.stockMin):''}</small><small class="stock-when${daily.checked.has(p.id)?' counted':''}">${esc(info)}</small></span>
    </button>
    <div class="fle-stock-amount"><strong><span class="sr-only">Réserve </span>${remaining}</strong>${badge}${after?'<small>'+after+'</small>':''}</div>
    <div class="fle-shelf-quick ${shelfClass}">${shelfUI}</div>
    <button type="button" class="fle-stock-adjust" data-stock-edit="${esc(p.id)}" aria-label="${action} · ${esc(p.name)}">${window.FreshUI.icon(canSet?countNow?'check':'edit':'lock')}${action}</button>
   </article>`;
  }).join('')||'<div class="fle-stock-empty">'+(daily.complete&&filter==='pending'?'Tous les produits actifs ont été comptés aujourd’hui.':'Aucun produit avec ces filtres.')+'</div>';
 }
 function edit(id,forCount=false){
  if(!needAdmin())return;
  const p=byId(id);if(!p)return;
  currentId=id;editBaseline=baseline(p);
  $('fleStockError').textContent='';
  $('fleStockDialogTitle').textContent=p.name;
  $('fleStockDialogIntro').textContent=known(p)?'En stock : '+p.stock+' '+p.unit:'Aucun inventaire enregistré pour ce produit.';
  $('fleStockWhen').textContent=countInfo(p,new Date());
  for(const opt of $('fleStockType').options)opt.disabled=!known(p)&&opt.value!=='count';
  $('fleStockType').value=!known(p)||forCount?'count':'add';
  $('fleStockMin').value=p.stockMin||0;
  $('fleStockNote').value='';
  updateType();
  $('fleStockMovementHistory').innerHTML=(p.stockEvents||[]).slice(-5).reverse().map(e=>
   '<li><strong>'+esc(e.kind)+'</strong> · '+esc(date(e.at))+'<small>'+esc(e.before===null?'?':e.before)+' → '+esc(e.after)+(e.note?' · '+esc(e.note):'')+'</small></li>').join('')||'<li>Aucun mouvement enregistré.</li>';
  $('fleStockDialog').showModal();
  $('fleStockQty').focus({preventScroll:true});
  $('fleStockQty').select();
 }
 function updateType(){
  const p=byId(currentId);if(!p)return;
  const type=$('fleStockType').value;
  $('fleStockQtyLabel').textContent=type==='count'?'Quantité comptée':type==='set'?'Stock corrigé':type==='add'?'Quantité entrée':'Quantité sortie';
  $('fleStockSubmit').textContent=type==='count'?'Confirmer le comptage':'Enregistrer le stock';
  $('fleCountNote').hidden=type!=='count';
  $('fleStockError').textContent='';
  $('fleStockQty').value=type==='count'||type==='set'?(known(p)?p.stock:''):1;
  $('fleStockQty').focus();
 }
 function submit(e){
  e.preventDefault();
  if(!currentId||!needAdmin())return;
  if(editBaseline!==baseline(byId(currentId))){
   $('fleStockError').textContent='Ce produit a changé depuis l’ouverture. Ferme cette fiche et vérifie les nouvelles valeurs.';return;
  }
  const type=$('fleStockType').value,value=Number($('fleStockQty').value),
        minimum=Number($('fleStockMin').value),note=$('fleStockNote').value.trim();
  if(!$('fleStockQty').value.trim()||!Number.isSafeInteger(value)||value<0||value>1000000||
     !Number.isSafeInteger(minimum)||minimum<0||minimum>1000000){
   $('fleStockError').textContent='Indique des nombres entiers valides.';return;
  }
  $('fleStockError').textContent='';
  window.dispatchEvent(new CustomEvent('fle:stock-commit',{detail:{id:currentId,type,value,minimum,note}}));
 }
 function receive(){
  if(!needAdmin())return;
  const list=state.products.filter(p=>p.status==='active'&&p.qty>0);
  if(!list.length)return;
  const unset=list.filter(p=>!known(p));
  if(unset.length){
   alert('Stock initial manquant pour '+unset.length+' produit(s). Fais d’abord leur inventaire pour éviter un stock erroné.');
   return;
  }
  if(!confirm(window.FreshDeskOrders.label(state.orderDay)+' · Confirmer la réception de '+list.length+' produit(s) ?\n\nLe stock de chaque produit sera augmenté des quantités commandées.\nLes quantités de commande seront remises à zéro.\n\nImprimer un bon seul ne fait jamais cela.'))return;
  window.dispatchEvent(new CustomEvent('fle:stock-commit',{detail:{type:'receive',orderDay:state.orderDay||''}}));
 }
 function mountBatch(){
  const dialog=document.createElement('dialog');
  dialog.id='batchDialog';dialog.setAttribute('aria-labelledby','batchTitle');
  dialog.innerHTML=`<header><h2 id="batchTitle">Valider l’inventaire</h2><button id="batchClose" type="button" aria-label="Fermer">${window.FreshUI.icon('close')}</button></header>
   <p id="batchSummary"></p>
   <p class="hint">Les quantités de réserve restent identiques. La validation concerne tous les produits actifs à vérifier, même ceux masqués par un filtre.</p>
   <details id="batchReview"><summary>Voir les quantités</summary><ul id="batchRows"></ul></details>
   <div id="batchMissing" hidden><p id="batchWarning"></p><button id="batchFill" type="button">Renseigner les quantités manquantes</button></div>
   <p id="batchError" role="alert"></p>
   <button id="batchConfirm" class="primary" type="button"></button>
   <button id="batchCancel" type="button" class="text-btn">Annuler</button>`;
  document.body.append(dialog);
  let snapshot='';
  $('batchClose').onclick=$('batchCancel').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
  $('batchFill').onclick=()=>{
   dialog.close();
   inventoryFilter('unknown');
   $('fleStockStatusFilter').value='active';render();
  };
  $('fleBatch').onclick=()=>{
   if(!needAdmin())return;
   const {ready,missing,token}=inventory.batch(state.products);
   snapshot=token;
   $('batchReview').open=false;
   $('batchReview').hidden=!ready.length;
   $('batchRows').innerHTML=ready.sort((a,b)=>a.name.localeCompare(b.name,'fr')).map(p=>
    '<li><span>'+esc(p.name)+'</span><strong>'+esc(p.stock)+' '+esc(p.unit)+'</strong></li>').join('');
   $('batchSummary').textContent=ready.length?window.FreshUI.count(ready.length,'produit')+' à confirmer en une fois':'Aucune quantité à confirmer';
   $('batchMissing').hidden=!missing.length;
   $('batchWarning').textContent=window.FreshUI.count(missing.length,'produit')+' sans quantité · '+missing.slice(0,3).map(p=>p.name).join(', ')+(missing.length>3?'…':'')+'. L’inventaire restera incomplet.';
   $('batchConfirm').hidden=!ready.length;
   $('batchConfirm').textContent='Je confirme les quantités ('+ready.length+')';
   $('batchError').textContent='';
   dialog.showModal();
  };
  $('batchConfirm').onclick=()=>{
   if(!needAdmin())return;
   window.dispatchEvent(new CustomEvent('fle:stock-commit',{detail:{type:'confirm-counts',token:snapshot}}));
  };
  window.addEventListener('fle:stock-feedback',event=>{
   if(!dialog.open)return;
   if(event.detail.ok){dialog.close();window.scrollTo({top:0,behavior:'instant'})}
   else $('batchError').textContent=event.detail.message;
  });
 }
 function mount(){
  if($('fleStockPanel'))return;
  const sidebar=document.querySelector('.side [data-view="order"]');
  const tabs=document.querySelector('.tabs [data-view="order"]');
  const mobile=document.querySelector('.fle-mobile-nav [data-view="order"]');
  const workspace=$('fle-catalogue');
  const toolbar=document.querySelector('.workspace-head .toolbar-actions');
  if(!sidebar||!tabs||!workspace||!mobile)return;
  if(toolbar)toolbar.insertAdjacentHTML('beforeend',
   '<button id="fleStockMarkSent" type="button" class="btn fle-stock-mark-sent" data-icon="check" hidden>Marquer comme envoyée</button>'+
   '<button id="fleStockCancelSent" type="button" class="btn fle-stock-cancel-sent" data-icon="close" hidden>Annuler l’envoi enregistré</button>'+
   '<button id="fleStockReceiveOrder" type="button" class="btn fle-stock-receive-order" data-icon="stock" hidden>Réceptionner la commande</button>');
  sidebar.insertAdjacentHTML('afterend','<button type="button" data-stock-open id="fleStockSidebar">▤ &nbsp; Stock du magasin</button>');
  tabs.insertAdjacentHTML('afterend','<button type="button" data-stock-open id="fleStockTab">▤ Stock</button>');
  mobile.insertAdjacentHTML('afterend','<button type="button" data-stock-open id="fleStockMobile" aria-label="Consulter les stocks"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7 12 3l9 4v10l-9 4-9-4V7Z"/><path d="m3 7 9 4 9-4M12 11v10"/></svg><span>Stock</span></button>');
  workspace.querySelector('.page-hero').insertAdjacentHTML('afterend',
   '<button id="fleOrderCheck" type="button" aria-controls="fleStockPanel" hidden></button>');
  const panel=document.createElement('section');panel.id='fleStockPanel';panel.className='fle-stock-panel';
  panel.setAttribute('aria-label','Gestion du stock du magasin');
  panel.innerHTML=`
   <header class="page-hero">
    <div><small class="kicker">Inventaire du jour</small><h1>Stock</h1><p><strong id="fleStockTracked">0</strong> produits actifs comptés</p>
     <progress id="fleDailyBar" max="1" value="0" aria-label="Produits actifs comptés aujourd’hui"></progress>
    </div><div class="illustration" aria-hidden="true"></div>
   </header>
   <section id="fleDaily" aria-label="Suivi de l’inventaire">
    <div class="daily-log" role="status">
     <span id="fleLastCompleteTitle">Dernier inventaire complet</span>
     <strong id="fleLastComplete"></strong>
     <span id="fleLatestCount" hidden></span>
     <span id="fleInventorySync" hidden></span>
    </div>
    <div class="daily-actions">
     <button id="flePendingToggle" type="button" aria-controls="fleStockRows"></button>
     <button id="fleBatch" type="button" aria-haspopup="dialog">Valider l’inventaire</button>
    </div>
   </section>
   <label id="stockDelivery" class="day-switch" hidden>Livraison<select id="stockDay" aria-label="Livraison à réceptionner"></select></label>
   <div class="fle-stock-stats" role="group" aria-label="Filtrer le stock">
    <button data-inventory="low"><strong id="fleStockLow">0</strong>À surveiller</button>
    <button data-inventory="unknown"><strong id="fleStockUnknown">0</strong>Sans quantité</button>
    <button data-inventory="ordered"><strong id="fleStockOrders">0</strong>À recevoir</button>
   </div>
   <button id="fleStockReceive" type="button" class="fle-stock-receive" data-icon="stock">Réceptionner la commande</button>
   <p id="fleStockNotice" class="sr-only" hidden>Stocks enregistrés sur cet appareil uniquement.</p>
   <p id="fleStockManageHint" class="sr-only" hidden>Active la gestion pour modifier le stock.</p>
   <div class="search-strip"><label class="search-box" data-icon="search"><input type="search" id="fleStockSearch" aria-label="Rechercher dans le stock" placeholder="Rechercher dans le stock" autocomplete="off"></label></div>
   <div class="fle-stock-filters" role="group" aria-label="Filtres du stock">
    <label class="fle-stock-field">Type
     <select id="fleStockCategoryFilter"><option value="all">Tous</option><option value="Fruit">Fruits</option><option value="Légume">Légumes</option></select>
    </label>
    <label class="fle-stock-field">Statut
     <select id="fleStockStatusFilter"><option value="all">Tous</option><option value="active">Actifs</option><option value="paused">En pause</option></select>
    </label>
    <label class="fle-stock-field">Stock
     <select id="fleStockFilter"><option value="all">Tous</option><option value="low">À surveiller</option><option value="pending">À vérifier</option><option value="checked">Comptés du jour</option><option value="unknown" title="À inventorier">Sans quantité</option><option value="ordered">À recevoir</option></select>
    </label>
    <label class="fle-stock-field">Remplissage
     <select id="fleStockShelfFilter"><option value="all">Tous</option><option value="empty">Vide · 0 %</option><option value="low">&lt; 50 %</option><option value="mid">50 à 99 %</option><option value="full">Plein</option><option value="unset">Inconnu</option></select>
    </label>
   </div>
   <div class="fle-stock-results">
     <span id="fleStockCount" class="fle-stock-count" role="status">0 produit</span>
     <button id="fleStockReset" class="text-btn" type="button" hidden>Réinitialiser</button>
    </div>
   <div id="fleStockRows" class="fle-stock-rows"></div>`;
  workspace.parentNode.insertBefore(panel,document.querySelector('.tabs'));
  const dialog=document.createElement('dialog');dialog.className='fle-stock-dialog';dialog.id='fleStockDialog';dialog.setAttribute('aria-labelledby','fleStockDialogTitle');
  dialog.innerHTML='<form id="fleStockForm"><header><span>Stock en réserve</span><button type="button" class="fle-stock-close" data-icon="close" aria-label="Fermer"></button></header>'+
   '<h2 id="fleStockDialogTitle">Produit</h2><p id="fleStockDialogIntro"></p><p id="fleStockWhen"></p>'+
   '<label>Action<select id="fleStockType"><option value="count">Inventaire · comptage physique</option><option value="set">Correction sans comptage</option><option value="add">Entrée en stock (+)</option><option value="remove">Sortie du stock (−)</option><option value="waste">Perte / casse (−)</option></select></label>'+
   '<label><span id="fleStockQtyLabel">Quantité</span><input id="fleStockQty" type="number" min="0" max="1000000" step="1" required inputmode="numeric"></label>'+
   '<label>Seuil d’alerte (0 = désactivé)<input id="fleStockMin" type="number" min="0" max="1000000" step="1" required inputmode="numeric"></label>'+
   '<label>Motif / remarque (facultatif)<input id="fleStockNote" type="text" maxlength="140" placeholder="Ex. Inventaire du matin"></label>'+
   '<p id="fleStockError" class="fle-stock-error" role="alert"></p>'+
   '<p id="fleCountNote" hidden>Confirme après avoir compté la réserve, même si la quantité est inchangée.</p>'+
   '<button type="submit" id="fleStockSubmit" class="fle-stock-submit">Enregistrer le stock</button>'+
   '<section class="fle-stock-movements"><strong>Derniers mouvements</strong><ul id="fleStockMovementHistory"></ul></section></form>';
  document.body.appendChild(dialog);
  mountBatch();
  document.querySelectorAll('[data-stock-open]').forEach(btn=>btn.addEventListener('click',()=>changeView(true)));
  // The core catalogue/order links have their own click handlers.
  document.addEventListener('click',e=>{if(e.target.closest('[data-view],[data-rayon-open]'))changeView(false)},true);
  panel.querySelectorAll('[data-inventory]').forEach(button=>button.onclick=()=>{
   const control=$('fleStockFilter');
   control.value=control.value===button.dataset.inventory?'all':button.dataset.inventory;
   render();
  });
  $('flePendingToggle').onclick=()=>inventoryFilter($('flePendingToggle').getAttribute('aria-pressed')==='true'?'all':$('fleDaily').classList.contains('is-done')?'checked':'pending');
  $('fleOrderCheck').onclick=()=>inventoryFilter($('fleDaily').classList.contains('is-done')?'checked':'pending');
  document.addEventListener('visibilitychange',updateDay);
  const refreshInventory=()=>showInventory(state.products,new Date());
  window.addEventListener('online',refreshInventory);
  window.addEventListener('offline',refreshInventory);
  new MutationObserver(refreshInventory).observe($('syncDot'),{attributes:true,attributeFilter:['class']});
  window.addEventListener('pageshow',updateDay);
  setInterval(updateDay,30000);
  $('fleStockSearch').addEventListener('input',render);
  const filters=panel.querySelectorAll('.fle-stock-filters select');
  filters.forEach(control=>control.addEventListener('change',render));
  $('fleStockReset').addEventListener('click',()=>{
   $('fleStockSearch').value='';
   filters.forEach(control=>{control.value='all'});
   render();
   $('fleStockCategoryFilter').focus({preventScroll:true});
  });
  $('fleStockRows').addEventListener('click',e=>{
   const insights=e.target.closest('[data-insights-open]');
   if(insights){window.dispatchEvent(new CustomEvent('fle:insights-open',{detail:{id:insights.dataset.insightsOpen}}));return}
   const b=e.target.closest('[data-stock-edit]');if(b)edit(b.dataset.stockEdit,$('fleStockFilter').value==='pending');
  });
  $('fleStockRows').addEventListener('change',e=>{
   const select=e.target.closest('select[data-shelf-set]');
   if(!select)return;
   if(!needAdmin()){render();return}
   window.dispatchEvent(new CustomEvent('fle:shelf-set',{detail:{id:select.dataset.shelfSet,value:select.value}}));
  });
  $('fleStockType').addEventListener('change',updateType);
  $('fleStockForm').addEventListener('submit',submit);
  $('stockDay').onchange=e=>window.dispatchEvent(new CustomEvent('fle:delivery-pick',{detail:{day:e.target.value}}));
  $('fleStockReceive').addEventListener('click',receive);
  $('fleStockReceiveOrder')?.addEventListener('click',receive);
  $('fleStockMarkSent')?.addEventListener('click',()=>window.dispatchEvent(new Event('fle:order-sent')));
  $('fleStockCancelSent')?.addEventListener('click',()=>window.dispatchEvent(new Event('fle:order-cancel')));
  window.addEventListener('fle:stock-edit',e=>{if(e.detail?.id)edit(e.detail.id)});
  dialog.querySelector('.fle-stock-close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
  window.addEventListener('fle:stock-feedback',e=>{
   window.dispatchEvent(new Event('fle:request-state'));
   if(e.detail?.ok&&dialog.open)dialog.close();
   else if(dialog.open&&e.detail?.message)$('fleStockError').textContent=e.detail.message;
  });
  window.addEventListener('fle:state',e=>{state=e.detail||state;if(open)changeButtons();render()});
  window.dispatchEvent(new Event('fle:request-state'));
 }
 function changeButtons(){
  document.querySelectorAll('[data-stock-open]').forEach(x=>x.classList.add('active'));
  document.querySelectorAll('.side [data-view],.fle-mobile-nav [data-view]').forEach(x=>x.classList.remove('active'));
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();

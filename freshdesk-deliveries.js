/* Interface des livraisons. Toutes les écritures passent par le catalogue. */
(function(){
 'use strict';
 const $=id=>document.getElementById(id);
 const model=window.FreshDeskOrders;
 function choose(select,groups,day){
  const key=JSON.stringify(groups);
  if(select.dataset.items!==key){
   select.replaceChildren(...groups.map(({day,count,sent})=>new Option(
    model.label(day,true)+' · '+count+' produit'+(count>1?'s':'')+(sent?' · '+(sent===count?'Envoyée':'En partie envoyée'):''),day)));
   select.dataset.items=key;
  }
  select.value=day;
 }
 function mount({context,pick,apply,manage,showCatalog}){
  const modal=$('deliveryDialog'),form=$('deliveryForm'),field=$('deliveryDay');
  let origin,signature,sourceLabel,hasSent,editing=false;
  const modes=[...form.querySelectorAll('input[name="how"]')];
  const mode=()=>editing?'move':form.elements.how.value;
  function refresh(){
   const value=field.value;
   $('deliveryDateLabel').textContent=model.validDate(value)?'Livraison · '+model.label(value):'Date de livraison';
   $('deliveryError').textContent='';
   $('deliverySource').textContent=sourceLabel+(hasSent&&mode()==='move'?' · Le statut et l’heure de l’envoi sont conservés.':'');
   for(const b of $('deliveryQuick').children)b.setAttribute('aria-pressed',String(b.dataset.day===value));
   $('deliverySubmit').textContent=mode()==='move'?'Enregistrer la date':mode()==='copy'?'Créer la copie':'Créer la commande';
  }
  function show(move){
   if(!manage())return;
   const {products,day}=context();
   const current=model.summary(products,day);
   origin=day;signature=model.signature(products,origin);editing=move;
   form.reset();field.min=model.today();field.value='';
   $('deliveryTitle').textContent=move?'Modifier la livraison':'Planifier une commande';
   $('deliveryMoveText').textContent=day?'Changer la date actuelle':'Dater la commande actuelle';
   $('deliveryMode').hidden=move||!current.count;
   hasSent=current.sent>0;
   modes[1].parentElement.hidden=!!day&&hasSent;
   sourceLabel='Commande actuelle · '+model.label(day)+' · '+window.FreshUI.count(current.count,'produit')+
    (hasSent?(current.sent===current.count?' · Envoyée':' · En partie envoyée'):'');
   const group=$('deliveryQuick');
   group.replaceChildren();
   const taken=new Set(model.dates(products));
   for(let i=0;i<7;i++){
    const date=new Date(Date.parse(field.min)+i*86400000),key=date.toISOString().slice(0,10);
    const b=document.createElement('button');
    b.type='button';b.dataset.day=key;b.disabled=taken.has(key);
    b.title=model.label(key)+(b.disabled?' · Déjà prévue':'');
    b.setAttribute('aria-label',b.title);
    const num=document.createElement('strong');num.textContent=date.getUTCDate();
    b.append(model.label(key,true).split(' ')[0].slice(0,3),num);
    b.onclick=()=>{field.value=key;refresh()};
    group.append(b);
   }
   refresh();modal.showModal();
  }
  $('deliveryClose').onclick=()=>modal.close();
  modal.addEventListener('click',e=>{if(e.target===modal)modal.close()});
  field.oninput=refresh;
  $('deliveryMode').onchange=refresh;
  $('deliveryAdd').onclick=()=>show(false);
  $('deliveryReschedule').onclick=()=>{$('orderTools').close();show(true)};
  $('deliveryRemove').onclick=()=>{
   const {day,products}=context();
   if(!day||!manage())return;
   const sum=model.summary(products,day);
   if(sum.sent)return;
   if(confirm('Supprimer la commande du '+model.label(day)+' ('+window.FreshUI.count(sum.count,'produit')+') ?\nLes autres commandes et le stock seront conservés.'))apply('remove',day);
  };
  form.onsubmit=e=>{
   e.preventDefault();
   const {products,day}=context();
   try{
    if(day!==origin||signature!==model.signature(products,origin))throw Error('La commande a changé. Ferme cette fenêtre et rouvre-la pour vérifier les quantités.');
    if(!model.validDate(field.value)||field.value<model.today())throw Error('Choisis une date à partir d’aujourd’hui.');
    if(apply(mode(),field.value))modal.close();
   }catch(error){$('deliveryError').textContent=error.message}
  };
  $('deliveryProducts').onclick=showCatalog;
  $('catalogDay').onchange=e=>pick(e.target.value);
  $('deliveryCards').onclick=e=>{
   const button=e.target.closest('button[data-day]');
   if(button)pick(button.dataset.day);
  };
  return function draw(groups,order){
   const {day}=context();
   const current=groups.find(g=>g.day===day)||groups[0];
   $('deliveryPanel').hidden=!order;
   $('catalogDelivery').hidden=order||groups.length<2;
   $('deliveryProducts').hidden=!current.count;
   $('deliveryRemove').hidden=!day||!!current.sent;
   $('deliveryReschedule').lastChild.textContent=day?'Modifier la date':'Attribuer une date';
   $('orderTitle').textContent=day?model.label(day):'Commande sans date';
   choose($('catalogDay'),groups,day);
   const cards=$('deliveryCards'),key=JSON.stringify(groups);
   if(cards.dataset.items!==key){
    cards.dataset.items=key;
    cards.replaceChildren(...groups.map(g=>{
     const b=document.createElement('button');
     b.type='button';b.dataset.day=g.day;
     const title=document.createElement('strong'),count=document.createElement('span');
     title.textContent=model.label(g.day,true);
     count.textContent=g.count?window.FreshUI.count(g.count,'produit'):'Vide';
     b.append(title,count);
     if(g.sent){
      const sent=document.createElement('small');sent.textContent=g.sent===g.count?'Envoyée':'En partie envoyée';b.append(sent);
     }
     b.setAttribute('aria-label',model.label(g.day)+' · '+count.textContent+(g.sent?' · '+b.lastChild.textContent:''));
     return b;
    }));
   }
   for(const b of cards.children)b.setAttribute('aria-pressed',String(b.dataset.day===day));
  };
 }
 window.FreshDeskDeliveries=Object.freeze({mount,choose});
})();

/* Inventaire physique de réserve. Un seul contrôle par référence et par jour
   pour la progression, quel que soit le nombre d'emplacements en rayon. */
(function(){
 'use strict';
 const zone='Europe/Paris';
 const calendar=new Intl.DateTimeFormat('fr-FR',{timeZone:zone,day:'2-digit',month:'2-digit',year:'numeric'});
 const clock=new Intl.DateTimeFormat('fr-FR',{timeZone:zone,hour:'2-digit',minute:'2-digit'});
 const day=value=>calendar.format(new Date(value));
 function timestamp(value){
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value))return null;
  const ms=Date.parse(value);
  if(!Number.isFinite(ms))return null;
  const stamp=new Date(ms).toISOString();
  return stamp.slice(0,19)===value.slice(0,19)?stamp:null;
 }
 function label(value,now=new Date()){
  const when=day(value)===day(now)?'Aujourd’hui':day(value);
  return when+' à '+clock.format(new Date(value));
 }
 // Les anciennes écritures « Inventaire » mélangeaient corrections et comptages.
 // Seul le nouvel acte explicite peut valider une référence.
 function previousEvent(product,kind){
  const events=Array.isArray(product.stockEvents)?product.stockEvents:[];
  for(let i=events.length-1;i>=0;i--){
   const e=events[i];
   if(e?.kind==='Changement unité'||e?.kind==='Restauration historique')break;
   if(e?.kind===kind&&timestamp(e.at))return timestamp(e.at);
  }
  return null;
 }
 function read(product){
  const hasStock=product.stock!=null&&product.stock!==''&&Number.isSafeInteger(Number(product.stock))&&Number(product.stock)>=0;
  const counted=Object.hasOwn(product,'countedAt')?timestamp(product.countedAt):previousEvent(product,'Comptage');
  return {countedAt:hasStock?counted:null,inventoryCompletedAt:timestamp(product.inventoryCompletedAt)};
 }
 function summary(products,now=new Date()){
  const today=day(now),checked=new Set(),pending=new Set();
  let last=null,completeAt=null,legacy=null;
  const visible=at=>at&&Date.parse(at)<=+now;
  for(const p of products){
   const {countedAt,inventoryCompletedAt}=read(p);
   if(visible(inventoryCompletedAt)&&(!completeAt||inventoryCompletedAt>completeAt))completeAt=inventoryCompletedAt;
   if(p.status!=='active')continue;
   if(visible(countedAt)){
    if(!last||countedAt>last)last=countedAt;
    if(day(countedAt)===today){checked.add(p.id);continue}
   }else if(!last&&p.stock!=null){
    const old=previousEvent(p,'Inventaire');
    if(visible(old)&&(!legacy||old>legacy))legacy=old;
   }
   pending.add(p.id);
  }
  return {today,checked,pending,last,completeAt,legacy:last?null:legacy,total:checked.size+pending.size,
   complete:checked.size>0&&!pending.size};
 }
 function record(products,product,at){
  // Conserver l'heure de fin même si un produit est recompté ou si le
  // comptage du lendemain a débuté. Le catalogue est sauvegardé en bloc.
  const instant=new Date(at);
  const wasComplete=summary(products,instant).complete;
  product.countedAt=at;
  if(product.status!=='active'||wasComplete)return;
  if(summary(products,instant).complete){
   for(const p of products)p.inventoryCompletedAt=at;
  }
 }
 // Snapshot du périmètre et des valeurs réellement présentés à l'équipe.
 function batch(products,now=new Date()){
  const {pending,today}=summary(products,now),ready=[],missing=[],fields=[];
  for(const p of products){
   if(!pending.has(p.id))continue;
   fields.push([p.id,p.name,p.unit,p.stock,p.stockUpdatedAt,p.countedAt]);
   if(Number.isSafeInteger(p.stock)&&p.stock>=0&&p.stock<=1000000)ready.push(p);
   else missing.push(p);
  }
  return {ready,missing,token:JSON.stringify([today,fields])};
 }
 function confirmBatch(products,token,at){
  const selection=batch(products,new Date(at));
  if(!selection.ready.length||token!==selection.token)return null;
  for(const p of selection.ready)p.countedAt=at;
  if(!selection.missing.length)for(const p of products)p.inventoryCompletedAt=at;
  return selection;
 }
 window.FreshDeskInventory=Object.freeze({read,summary,day,label,record,previousEvent,batch,confirmBatch});
})();

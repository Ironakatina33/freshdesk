/* Le catalogue reste l'unique objet sauvegardé. La sélection est propre à
   l'appareil. qty et analytics.sentQty restent la commande historique sans date. */
(function(){
 'use strict';
 const validDate=key=>typeof key==='string'&&/^[1-9]\d{3}-\d\d-\d\d$/.test(key)&&
  Number.isFinite(Date.parse(key))&&new Date(key).toISOString().slice(0,10)===key;
 const today=(now=new Date())=>new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',
  year:'numeric',month:'2-digit',day:'2-digit'}).format(now).split('/').reverse().join('-');
 const formats=['long','short'].map((size,i)=>new Intl.DateTimeFormat('fr-FR',{
  timeZone:'UTC',weekday:size,day:'numeric',month:i?'short':'long',...(i===0?{year:'numeric'}:{})}));
 function label(day,short=false){
  if(!validDate(day))return 'Sans date';
  const date=formats[short?1:0].format(new Date(day));
  return date[0].toUpperCase()+date.slice(1);
 }
 const quantity=num=>Number.isSafeInteger(num)&&num>=0&&num<=1000000;
 const blank=()=>({qty:0,sentQty:0,lastSentAt:null});
 function normalize(raw){
  const result={};
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return result;
  for(const [key,line] of Object.entries(raw)){
   if(!validDate(key)||!quantity(line?.qty))continue;
   result[key]={qty:line.qty};
   if(quantity(line.sentQty)&&line.sentQty>0){
    result[key].sentQty=line.sentQty;
    result[key].lastSentAt=typeof line.lastSentAt==='string'&&Number.isFinite(Date.parse(line.lastSentAt))?
     new Date(line.lastSentAt).toISOString():null;
   }
  }
  return result;
 }
 function dates(products){
  const keys=new Set();
  for(const p of products)for(const key of Object.keys(p.deliveryOrders||{}))if(validDate(key))keys.add(key);
  return [...keys].sort();
 }
 function line(p,day){
  if(!day)return {qty:p.qty,sentQty:p.analytics?.sentQty||0,lastSentAt:p.analytics?.lastSentAt||null};
  return {...blank(),...p.deliveryOrders?.[day]};
 }
 function write(p,day,{qty,sentQty=0,lastSentAt=null}){
  if(!day){
   p.analytics??=window.FreshDeskAnalytics.normalize(p);
   p.qty=qty;p.analytics.sentQty=sentQty;p.analytics.lastSentAt=lastSentAt;
  }else{
   if(!validDate(day)||!quantity(qty))throw Error('Date ou quantité invalide.');
   p.deliveryOrders??={};
   p.deliveryOrders[day]=sentQty?{qty,sentQty,lastSentAt}:{qty};
  }
 }
 function setQty(p,day,qty){
  if(!quantity(qty)||line(p,day).sentQty)return false;
  write(p,day,{qty});return true;
 }
 function project(p,day){
  if(!day)return p;
  const {qty,sentQty,lastSentAt}=line(p,day);
  return {...p,qty,analytics:{...p.analytics,sentQty,lastSentAt}};
 }
 function summary(products,day){
  let count=0,sent=0;
  for(const p of products){
   const item=line(p,day);
   if(p.status==='active'&&item.qty>0)count++;
   if(item.sentQty>0)sent++;
  }
  return {day,count,sent};
 }
 function signature(products,day){
  return JSON.stringify([day,dates(products),products.map(p=>[p.id,p.status,p.unit,line(p,day)])]);
 }
 // A zero line keeps an empty scheduled order visible until explicitly removed.
 function keepDates(products,keys){
  if(!products.length)return;
  const existing=new Set(dates(products));
  for(const day of keys)if(!existing.has(day))write(products[0],day,blank());
 }
 function clear(products,day,remove=false){
  if(products.some(p=>line(p,day).sentQty))throw Error('Annule d’abord le marquage de l’envoi.');
  for(const p of products){
   if(day){if(p.deliveryOrders)delete p.deliveryOrders[day]}
   else write(p,'',blank());
  }
  if(day&&!remove)keepDates(products,[day]);
 }
 function plan(products,source,target,mode){
  if(!products.length)throw Error('Ajoute un produit au catalogue avant de planifier une commande.');
  const available=dates(products);
  if(!validDate(target)||!['new','move','copy'].includes(mode))throw Error('Choisis une date de livraison.');
  if(available.includes(target))throw Error('Cette date est déjà prévue. Ouvre-la depuis la liste des commandes.');
  if(source&&!available.includes(source))throw Error('Cette commande a changé. Rouvre la liste.');
  const lines=products.map(p=>line(p,source));
  if(mode!=='new'&&lines.some(l=>!quantity(l.qty)))throw Error('Vérifie les quantités de la commande.');
  if(mode==='move'&&lines.some((l,i)=>l.sentQty&&(l.qty!==l.sentQty||products[i].status!=='active'))){
   throw Error('Les quantités ne correspondent plus à l’envoi enregistré. Vérifie la commande.');
  }
  if(mode!=='new'){
   products.forEach((p,i)=>{
    const item=lines[i];
    if(mode==='copy'){
     if(p.status==='active'&&item.qty)write(p,target,{qty:item.qty});
     return;
    }
    // Changer la date déplace aussi le suivi de l'envoi sans le comptabiliser à nouveau.
    if(!source&&p.status!=='active')return;
    if(item.qty)write(p,target,item);
    if(!source)write(p,'',blank());
    else if(p.deliveryOrders)delete p.deliveryOrders[source];
   });
  }
  keepDates(products,[target]);
 }
 // Les statistiques et les lots restent communs à la référence. Seul l'état
 // d'envoi appartient à la livraison sélectionnée.
 function track(p,day,type){
  const a=window.FreshDeskAnalytics;
  p.analytics??=a.normalize(p);
  const item=project(p,day);
  const suffix=day?' · '+label(day):' · Sans date';
  const qty=item.qty;
  if(type==='cancel'){
   if(!a.cancelOrder(item))return;
   item.analytics.events.at(-1).note+=suffix;
  }else if(type==='ordered'){
   if(!qty||item.analytics.sentQty)return;
   a.addEvent(item,{type,qty,note:'Commande marquée envoyée'+suffix});
  }else if(type==='received'){
   if(!qty||p.stock==null||!quantity(p.stock+qty))throw Error('Vérifie le stock avant réception.');
   a.addEvent(item,{type,qty,before:p.stock,after:p.stock+qty,note:'Réception confirmée'+suffix});
   p.stock+=qty;item.qty=0;
  }else throw Error('Action inconnue.');
  if(day){
   const {sentQty,lastSentAt}=line(p,'');
   p.analytics={...item.analytics,sentQty,lastSentAt};
   write(p,day,{qty:item.qty,sentQty:item.analytics.sentQty,lastSentAt:item.analytics.lastSentAt});
  }
 }
 window.FreshDeskOrders=Object.freeze({validDate,today,label,normalize,dates,line,setQty,project,summary,signature,keepDates,clear,plan,track});
})();

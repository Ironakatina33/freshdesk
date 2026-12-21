/* Shared planogram rules: no independent storage. */
(function(root){
 const zones=[{id:"legumes",label:"Face A · Long côté",short:"Face A",hint:"Côté légumes (indicatif)",icon:"A"},{id:"fruits",label:"Face B · Long côté",short:"Face B",hint:"Côté opposé",icon:"B"},{id:"saison",label:"Face C · Petit côté",short:"Face C",hint:"Extrémité 1",icon:"C"},{id:"libre",label:"Face D · Petit côté",short:"Face D",hint:"Extrémité 2",icon:"D"}];
 const slotZones=[...zones.map(z=>z.id),"fridge"];
 const BASE_LEVELS=3,MAX_LEVELS=12;
 const validLevel=n=>Number.isInteger(n)&&n>=1&&n<=MAX_LEVELS;
 const valid=v=>v&&typeof v==="object"&&validLevel(v.level)&&(slotZones.includes(v.zone)||v.zone==="unplaced"&&v.level<=BASE_LEVELS)&&Number.isInteger(v.order)&&v.order>=0&&v.order<=3000;
 const widthValue=v=>Number.isInteger(v)&&v>=1&&v<=12?v:1;
 const normalize=v=>valid(v)?{zone:v.zone,level:v.level,order:v.order,...(Number.isInteger(v.slot)&&v.slot>=1&&v.slot<=3000?{slot:v.slot}:{}),...(widthValue(v.span)>1?{span:v.span}:{})}:null;
 // A second facing is a position on the same product. Only the plan sees
 // the extra identity; inventory, history and orders keep one product row.
 function secondValue(value,primary){
  const first=normalize(primary),second=normalize(value);
  if(!first?.slot||!second?.slot||first.zone==="unplaced"||second.zone==="unplaced")return null;
  if(second.slot+widthValue(second.span)-1>3000)return null;
  if(first.zone===second.zone&&first.level===second.level&&
   first.slot<second.slot+widthValue(second.span)&&second.slot<first.slot+widthValue(first.span))return null;
  return second;
 }
 function extraId(products,id){
  let key="second:"+id;
  while(products.some(p=>p.id===key))key=":"+key;
  return key;
 }
 function facings(products){
  if(products.some(p=>p.secondaryOf)||!products.some(p=>p.secondPlacement))return products;
  const list=products.slice();
  for(const p of products){
   const pos=secondValue(p.secondPlacement,p.shelfPlacement);
   if(pos)list.push({...p,id:extraId(list,p.id),secondaryOf:p.id,shelfPlacement:pos,secondPlacement:null});
  }
  return list;
 }
 function placements(products){products=facings(products);const result=new Map(),groups=new Map();for(const p of products){const loc=normalize(p.shelfPlacement);if(loc){result.set(p.id,{...loc,suggested:false});continue}if(p.status==="paused"){result.set(p.id,{zone:"unplaced",level:1,order:0,suggested:true});continue}const z=p.category==="Légume"?"legumes":"fruits";if(!groups.has(z))groups.set(z,[]);groups.get(z).push(p)}
 // Adding a shelf must never reshuffle the existing placement suggestions.
 for(const [zone,items] of groups){items.sort((a,b)=>a.name.localeCompare(b.name,"fr")||a.id.localeCompare(b.id));const capacity=Math.max(1,Math.ceil(items.length/BASE_LEVELS));items.forEach((p,i)=>result.set(p.id,{zone,level:Math.min(BASE_LEVELS,Math.floor(i/capacity)+1),order:1000+i,suggested:true}))}return result}
 function move(products,id,zone,level,beforeId=null){if(!products.some(p=>p.id===id)||!normalize({zone,level,order:0})||(zone!=="unplaced"&&!hasLevel(products,zone,level)))return null;const loc=placements(products),target=products.filter(p=>p.id!==id&&loc.get(p.id)?.zone===zone&&loc.get(p.id)?.level===level).sort((a,b)=>loc.get(a.id).order-loc.get(b.id).order||a.id.localeCompare(b.id)).map(p=>p.id);let i=beforeId?target.indexOf(beforeId):-1;if(i<0)i=target.length;target.splice(i,0,id);return target.map((id,order)=>({id,placement:{zone,level,order}}))}
 // A capacity entry keeps an extra shelf visible even if every slot is empty.
 function layoutValue(v){
  const out={};
  if(v&&typeof v==="object")for(const [key,n] of Object.entries(v)){
   const [zone,raw]=key.split(":"),level=Number(raw);
   if(slotZones.includes(zone)&&validLevel(level)&&key===zone+":"+level&&Number.isInteger(n)&&n>=1&&n<=3000)out[key]=n;
  }
  return out;
 }
 function layout(products){
  for(const p of products){const saved=layoutValue(p.rayonLayout);if(Object.keys(saved).length)return saved}
  return {};
 }
 function levelCount(products,zone,saved=layout(products)){
  products=facings(products);
  if(!slotZones.includes(zone))return 0;
  let count=BASE_LEVELS;
  for(let i=BASE_LEVELS+1;i<=MAX_LEVELS;i++)if(saved[zone+":"+i])count=i;
  // An imported placement can be valid even when its layout is missing.
  for(const {shelfPlacement:p} of products)if(p?.zone===zone&&p.level>count&&valid(p))count=p.level;
  return count;
 }
 const hasLevel=(products,zone,level)=>slotZones.includes(zone)&&validLevel(level)&&(level<=BASE_LEVELS||level<=levelCount(products,zone));
 function changeShelf(products,zone,action){
  const next=layout(products),last=levelCount(products,zone,next);
  if(!products.length||!last)return null;
  if(action==="add"&&last<MAX_LEVELS){
   next[zone+":"+(last+1)]=Math.min(3000,shelfSlots(products,zone,last).capacity);
  }else if(action==="remove"&&last>BASE_LEVELS&&!shelfSlots(products,zone,last).occupied.size){
   delete next[zone+":"+last];
  }else return null;
  return next;
 }
 function shelfSlots(products,zone,level,prepared){
 if(!prepared)products=facings(products);
 const loc=prepared?.locations||placements(products),entries=products.filter(p=>loc.get(p.id)?.zone===zone&&loc.get(p.id)?.level===level).sort((a,b)=>loc.get(a.id).order-loc.get(b.id).order||a.id.localeCompare(b.id));
 const slots=new Map(),occupied=new Map(),widths=new Map(),rest=[];
 function fits(n,w){for(let i=n;i<n+w;i++)if(occupied.has(i))return false;return true}
 function assign(p,n,w){slots.set(n,p.id);widths.set(p.id,w);for(let i=n;i<n+w;i++)occupied.set(i,p.id)}
 for(const p of entries){const pos=loc.get(p.id),w=widthValue(pos.span);if(pos.slot&&fits(pos.slot,w))assign(p,pos.slot,w);else rest.push(p)}
 for(const p of rest){let n=1,w=widthValue(loc.get(p.id).span);while(!fits(n,w))n++;assign(p,n,w)}
 const max=Math.max(0,...occupied.keys()),base=zone==="legumes"||zone==="fruits"?6:3,saved=(prepared?.layout||layout(products))[zone+":"+level];return {slots,occupied,widths,capacity:Math.max(saved??Math.max(base,max+1),max),max,configured:saved!==undefined}
 }
 // Use the physical slots for both the overview and search directions. A
 // suggested placement may only have a sorting order, or a gap before it.
 function shelfMap(products){
  const items=facings(products),locations=placements(items),saved=layout(products);
  const shelves=new Map(),byProduct=new Map(),index=new Map();
  for(const item of items){
   index.set(item.id,item);
   const id=item.secondaryOf||item.id;
   if(!byProduct.has(id))byProduct.set(id,[]);
   byProduct.get(id).push(item.id);
  }
  for(const zone of slotZones){
   const count=levelCount(items,zone,saved),rows=[];
   for(let level=1;level<=count;level++){
    const row=shelfSlots(items,zone,level,{locations,layout:saved});
    for(const [slot,id] of row.slots)locations.get(id).slot=slot;
    rows.push(row);
   }
   shelves.set(zone,rows);
  }
  return {items,locations,index,byProduct,shelves};
 }
 // In touch mode only offer vacant destinations that fit the whole basket.
 // Existing baskets can still be exchanged through the placement form.
 function freeStarts(row,width=1,ignoreId=null){
  if(!row||widthValue(width)!==width)return [];
  const starts=[];
  let run=0;
  for(let n=1;n<=row.capacity;n++){
   const owner=row.occupied.get(n);
   run=owner!==undefined&&owner!==ignoreId?0:run+1;
   if(run>=width&&!row.occupied.has(n-width+1))starts.push(n-width+1);
  }
  return starts;
 }
 function slotMove(products,id,zone,level,slot,span,prepared){
 if(!prepared)products=facings(products);
 if(!products.some(p=>p.id===id)||!hasLevel(products,zone,level)||!Number.isInteger(slot)||slot<1||slot>3000)return null;
 const loc=prepared?.loc||placements(products),src=loc.get(id),dst=prepared?.dst||shelfSlots(products,zone,level),same=src.zone===zone&&src.level===level,from=same?dst:slotZones.includes(src.zone)?(prepared?.from||shelfSlots(products,src.zone,src.level)):null;
 if(span!==undefined&&(!Number.isInteger(span)||span<1||span>12))return null;
 const oldWidth=widthValue(src.span),w=span??oldWidth,sourceSlot=from?[...from.slots].find(([,v])=>v===id)?.[0]:null;
 if(slot+w-1>dst.capacity)return null;
 const blockers=new Set();for(let n=slot;n<slot+w;n++){const other=dst.occupied.get(n);if(other&&other!==id)blockers.add(other)}
 const displaced=blockers.size===1?[...blockers][0]:null;
 const result=new Map(),make=(id,z,l,n,w)=>({id,placement:{zone:z,level:l,order:n-1,slot:n,...(w>1?{span:w}:{})}});
 if(blockers.size){
 if(blockers.size!==1||!from||w!==oldWidth||dst.widths.get(displaced)!==w||dst.slots.get(slot)!==displaced||!sourceSlot)return null;
 for(let n=sourceSlot;n<sourceSlot+w;n++){const other=from.occupied.get(n);if(other&&other!==id&&other!==displaced)return null;if(same&&n>=slot&&n<slot+w)return null}
 }
 const record=(z,l,plan)=>{for(const [n,pid] of plan.slots)if(pid!==id&&pid!==displaced)result.set(pid,make(pid,z,l,n,plan.widths.get(pid)))};
 if(from&&!same)record(src.zone,src.level,from);record(zone,level,dst);
 if(displaced)result.set(displaced,make(displaced,src.zone,src.level,sourceSlot,w));
 result.set(id,make(id,zone,level,slot,w));return [...result.values()]
 }
 function removeSlot(products,id){const src=placements(products).get(id);if(!src)return null;let result=[{id,placement:{zone:"unplaced",level:1,order:0,...(widthValue(src.span)>1?{span:src.span}:{})}}];if(slotZones.includes(src.zone)){const plan=shelfSlots(products,src.zone,src.level);for(const [slot,pid] of plan.slots)if(pid!==id)result.push({id:pid,placement:{zone:src.zone,level:src.level,order:slot-1,slot,...(plan.widths.get(pid)>1?{span:plan.widths.get(pid)}:{})}})}return result}
 function compatibleSlots(products,id,zone,level,span){products=facings(products);const loc=placements(products),src=loc.get(id);if(!src||!slotZones.includes(zone))return [];const dst=shelfSlots(products,zone,level),from=slotZones.includes(src.zone)?shelfSlots(products,src.zone,src.level):null;return Array.from({length:dst.capacity},(_,i)=>!!slotMove(products,id,zone,level,i+1,span,{loc,dst,from}))}
 // Freeze a shelf's actual start slots, including any suggested positions.
 function positionsOn(plan,zone,level){
  return Array.from(plan.slots,([slot,id])=>({id,placement:{
   zone,level,order:slot-1,slot,...(plan.widths.get(id)>1?{span:plan.widths.get(id)}:{})
  }}));
 }
 function combinePositions(products,list,moves){
  const next=new Map(moves.map(m=>[m.id,m.placement]));
  const extras=new Map(list.filter(p=>p.secondaryOf).map(p=>[p.secondaryOf,p]));
  const updates=[];
  for(const p of products){
   const extra=extras.get(p.id);
   if(!next.has(p.id)&&!(extra&&next.has(extra.id)))continue;
   let first=normalize(next.get(p.id)||p.shelfPlacement);
   let second=extra?normalize(next.get(extra.id)||extra.shelfPlacement):null;
   if(second?.zone==="unplaced")second=null;
   if(first?.zone==="unplaced"&&second){first=second;second=null}
   if(!first||second&&!secondValue(second,first))return null;
   updates.push({id:p.id,placement:first,secondPlacement:second});
  }
  return updates;
 }
 // Validate a move, a second placement or a removal against a single snapshot.
 function slotChange(products,d){
  const {id,zone,level,slot,span}=d;
  let list=facings(products);
  const p=list.find(p=>p.id===id),origin=placements(list).get(id);
  if(!p||!origin)return null;
  const saved=layout(products),moves=[];
  const keepSize=pos=>{
   if(!pos||pos.zone==="unplaced")return;
   const plan=shelfSlots(list,pos.zone,pos.level);
   saved[pos.zone+":"+pos.level]=plan.capacity;
   return plan;
  };
  const source=keepSize(origin);
  if(!d.remove){
   if(!hasLevel(list,zone,level))return null;
   keepSize(d);
  }
  let key=id;
  if(d.duplicate){
   if(d.remove||!source||p.secondaryOf||p.secondPlacement)return null;
   moves.push(...positionsOn(source,origin.zone,origin.level));
   key=extraId(list,id);
   // An unplaced source cannot exchange with an occupied position.
   list=[...list,{...p,id:key,secondaryOf:id,shelfPlacement:{zone:"unplaced",level:1,order:0}}];
  }
  const changes=d.remove?removeSlot(list,key):slotMove(list,key,zone,level,slot,span);
  if(!changes)return null;
  const updates=combinePositions(products,list,[...moves,...changes]);
  return updates?{updates,layout:saved}:null;
 }
 function resizeShelf(products,zone,level,capacity){
  if(!hasLevel(products,zone,level)||!Number.isInteger(capacity)||capacity<1||capacity>3000)return null;
  const list=facings(products),plan=shelfSlots(list,zone,level);
  if(capacity<plan.max)return null;
  const updates=combinePositions(products,list,positionsOn(plan,zone,level));
  return updates?{updates,layout:{...layout(products),[zone+":"+level]:capacity}}:null;
 }
 function applyPlan(products,plan){
  if(!plan)return false;
  const moves=new Map(plan.updates.map(m=>[m.id,m]));
  for(const p of products){
   const move=moves.get(p.id);
   if(move){p.shelfPlacement=move.placement;p.secondPlacement=move.secondPlacement}
   p.rayonLayout={...plan.layout};
  }
  return true;
 }
 const faceValue=v=>zones.some(z=>z.id===v)?v:null;
 const fridgeFace=products=>products.map(p=>faceValue(p.rayonFridgeFace)).find(Boolean)||"fruits";
 const dateValue=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v?v:null;
 const dlcValue=v=>Array.isArray(v)?v.slice(0,30).filter(x=>x&&dateValue(x.date)&&Number.isSafeInteger(x.qty)&&x.qty>0&&x.qty<=100000).map(x=>({date:x.date,qty:x.qty})).sort((a,b)=>a.date.localeCompare(b.date)):[];
 function dateStatus(date,now=new Date()){const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);const diff=Math.round((Date.parse(date)-Date.parse(today))/86400000);return diff<0?"past":diff===0?"today":diff<=2?"soon":"later"}
 function productIcon(p){const n=String(p.name||'').toLowerCase();for(const [re,em] of [[/pomme de terre|pdt/,"🥔"],[/tomat|tmt/,"🍅"],[/banan/,"🍌"],[/pomme/,"🍎"],[/poire/,"🍐"],[/fraise/,"🍓"],[/raisin/,"🍇"],[/myrtille/,"🫐"],[/citron/,"🍋"],[/orange|clémentine|mandarine/,"🍊"],[/pastèque/,"🍉"],[/melon/,"🍈"],[/pêche|nectarine|abricot/,"🍑"],[/carotte/,"🥕"],[/avocat/,"🥑"],[/poivron/,"🫑"],[/oignon/,"🧅"],[/brocoli/,"🥦"],[/champignon/,"🍄"],[/kiwi/,"🥝"],[/ananas/,"🍍"]])if(re.test(n))return em;return p.category==="Fruit"?"🍎":"🥬"}
 const searchText=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("fr").trim();
 const fillLabel=v=>v===0?"Vide · 0 %":v===25?"Moins de 50 %":v===75?"50 à 99 %":v===100?"Plein · 100 %":"Non renseigné";
 const need=p=>p.shelfFill===0||p.shelfFill===25;
 root.FreshDeskRayon=Object.freeze({zones,normalize,secondValue,facings,slotChange,resizeShelf,applyPlan,placements,move,fillLabel,need,faceValue,fridgeFace,dateValue,dlcValue,dateStatus,layoutValue,layout,BASE_LEVELS,MAX_LEVELS,levelCount,hasLevel,changeShelf,shelfSlots,shelfMap,freeStarts,slotMove,removeSlot,widthValue,productIcon,searchText,compatibleSlots});
})(typeof window!=="undefined"?window:globalThis);

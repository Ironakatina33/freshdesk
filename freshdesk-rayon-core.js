/* Shared planogram rules: no independent storage. */
(function(root){
 const zones=[{id:"legumes",label:"Face A · Long côté",short:"Face A",hint:"Côté légumes (indicatif)",icon:"A"},{id:"fruits",label:"Face B · Long côté",short:"Face B",hint:"Côté opposé",icon:"B"},{id:"saison",label:"Face C · Petit côté",short:"Face C",hint:"Extrémité 1",icon:"C"},{id:"libre",label:"Face D · Petit côté",short:"Face D",hint:"Extrémité 2",icon:"D"}];
 const valid=v=>v&&typeof v==="object"&&[...zones.map(z=>z.id),"unplaced"].includes(v.zone)&&Number.isInteger(v.level)&&v.level>=1&&v.level<=3&&Number.isInteger(v.order)&&v.order>=0&&v.order<=3000;
 const normalize=v=>valid(v)?{zone:v.zone,level:v.level,order:v.order}:null;
 function placements(products){const result=new Map(),groups=new Map();for(const p of products){const loc=normalize(p.shelfPlacement);if(loc){result.set(p.id,{...loc,suggested:false});continue}if(p.status==="paused"){result.set(p.id,{zone:"unplaced",level:1,order:0,suggested:true});continue}const z=p.category==="Légume"?"legumes":"fruits";if(!groups.has(z))groups.set(z,[]);groups.get(z).push(p)}
 for(const [zone,items] of groups){items.sort((a,b)=>a.name.localeCompare(b.name,"fr")||a.id.localeCompare(b.id));const capacity=Math.max(1,Math.ceil(items.length/3));items.forEach((p,i)=>result.set(p.id,{zone,level:Math.min(3,Math.floor(i/capacity)+1),order:1000+i,suggested:true}))}return result}
 function move(products,id,zone,level,beforeId=null){if(!products.some(p=>p.id===id)||!normalize({zone,level,order:0}))return null;const loc=placements(products),target=products.filter(p=>p.id!==id&&loc.get(p.id)?.zone===zone&&loc.get(p.id)?.level===level).sort((a,b)=>loc.get(a.id).order-loc.get(b.id).order||a.id.localeCompare(b.id)).map(p=>p.id);let i=beforeId?target.indexOf(beforeId):-1;if(i<0)i=target.length;target.splice(i,0,id);return target.map((id,order)=>({id,placement:{zone,level,order}}))}
 const fillLabel=v=>v===0?"Vide · 0 %":v===25?"Moins de 50 %":v===75?"50 à 99 %":v===100?"Plein · 100 %":"Non renseigné";
 const need=p=>p.shelfFill===0||p.shelfFill===25;
 root.FreshDeskRayon=Object.freeze({zones,normalize,placements,move,fillLabel,need});
})(typeof window!=="undefined"?window:globalThis);

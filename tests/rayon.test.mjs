import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script,runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const host={};runInNewContext(read('freshdesk-rayon-core.js'),{window:host});const R=host.FreshDeskRayon;
const product=(id,slot,span=1,zone='fruits',level=1)=>({id,name:id,category:'Fruit',status:'active',stock:10,qty:2,shelfPlacement:{zone,level,order:slot-1,slot,span},rayonLayout:{'fruits:1':10,'legumes:1':8}});
const apply=(products,moves)=>products.map(p=>({...p,shelfPlacement:moves.find(m=>m.id===p.id)?.placement||p.shelfPlacement}));
test('Rayon: widening, shrinking and persistent gaps never affect stock',()=>{
 let data=[product('a',1),product('b',6,2)];
 let next=R.slotMove(data,'a','fruits',1,1,3);assert.ok(next);data=apply(data,next);
 let plan=R.shelfSlots(data,'fruits',1);assert.equal(plan.occupied.size,5);assert.equal(plan.capacity,10);assert.equal(plan.occupied.get(3),'a');assert.equal(plan.slots.has(3),false);
 assert.equal(R.slotMove(data,'a','fruits',1,1,6),null);assert.equal(R.slotMove(data,'a','fruits',1,9,3),null);
 data=apply(data,R.slotMove(data,'a','fruits',1,1,1));assert.equal(R.shelfSlots(data,'fruits',1).occupied.has(2),false);assert.equal(data[0].stock,10);assert.equal(data[0].qty,2);
 data=apply(data,R.removeSlot(data,'a'));assert.equal(R.shelfSlots(data,'fruits',1).slots.get(6),'b');assert.equal(R.placements(data).get('a').zone,'unplaced');
});
test('Rayon: equal-width swap between faces, incompatible swap blocked',()=>{
 let data=[product('a',1,2),product('b',3,2,'legumes'),product('c',6,1,'legumes')];
 assert.equal(R.slotMove(data,'a','legumes',1,6),null);
 let next=R.slotMove(data,'a','legumes',1,3);assert.ok(next);
 data=apply(data,next);assert.equal(R.placements(data).get('a').zone,'legumes');assert.equal(R.placements(data).get('b').zone,'fruits');assert.equal(R.shelfSlots(data,'legumes',1).occupied.get(4),'a');
});
test('Rayon: compatible slots agree with move validation, even with multi-width products',()=>{
 const data=[product('a',1,3),product('b',5,2)];
 const valid=R.compatibleSlots(data,'a','fruits',1,3);
 for(let i=0;i<valid.length;i++)assert.equal(valid[i],!!R.slotMove(data,'a','fruits',1,i+1,3));
 assert.equal(valid[0],true);assert.equal(valid[3],false);assert.equal(valid[8],false);
});
test('Rayon: frigo and DLC values survive sanitization; Paris day boundary',()=>{
 assert.equal(R.fridgeFace([]),'fruits');assert.equal(R.fridgeFace([{rayonFridgeFace:'libre'}]),'libre');
 assert.equal(R.normalize({zone:'fridge',level:2,order:0,slot:1,span:3}).span,3);
 assert.equal(R.dateValue('2026-02-31'),null);assert.equal(R.dlcValue([{date:'2026-12-10',qty:2},{date:'bad',qty:1}]).length,1);
 assert.equal(R.dateStatus('2026-12-08',new Date('2026-12-07T23:30:00Z')),'today');
 assert.equal(R.dateStatus('2026-12-07',new Date('2026-12-08T12:00:00Z')),'past');
});
test('Rayon: legacy data defaults to one cell and accent-insensitive search',()=>{
 assert.equal(R.widthValue(undefined),1);assert.equal(R.searchText(' PÊCHES '),'peches');assert.equal(R.productIcon({name:'PDT Rouge',category:'Légume'}),'🥔');
});
test('V2 UI: assets are versioned, new controls and sync guard are present',()=>{
 const html=read('index.html'),sw=read('freshdesk-sw.js'),ui=read('freshdesk-rayon.js'),css=read('freshdesk-polish.css');
 for(const path of ['freshdesk-rayon-core.js','freshdesk-rayon.js','freshdesk-stock.js','freshdesk-mobile.js','freshdesk-rayon.css','freshdesk-polish.css']){
 const m=html.match(new RegExp(path.replaceAll('.','\\.')+'\\?v=([0-9.]+)'));assert.ok(m,path);assert.ok(sw.includes('./'+path+'?v='+m[1]),path);if(path.endsWith('.js'))assert.doesNotThrow(()=>new Script(read(path)))}
 assert.match(html,/id="fleMoreDialog"/);assert.match(html,/id="mobileSyncText"/);assert.match(html,/revision!==readRevision/);assert.match(ui,/data-shelf-scroll/);assert.match(ui,/data-rayon-zoom/);assert.match(css,/grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);assert.match(css,/@media print/);
});
test('Extra shelves are empty, use the previous width and stay specific to each face',()=>{
 let data=[product('a',1,2),product('b',4),{id:'p',category:'Fruit',name:'Pêche',status:'active'}];
 data[0].rayonLayout['fruits:3']=11;
 const initial=[...R.placements(data)];
 assert.equal(R.levelCount(data,'fruits'),3);
 assert.equal(R.slotMove(data,'a','fruits',4,1),null);
 assert.equal(R.changeShelf(data,'fruits','remove'),null);
 const saved=R.changeShelf(data,'fruits','add');
 assert.equal(saved['fruits:4'],11);
 data=data.map(p=>({...p,rayonLayout:R.layoutValue(JSON.parse(JSON.stringify(saved)))}));
 assert.equal(R.levelCount(data,'fruits'),4);
 assert.equal(R.levelCount(data,'legumes'),3);
 assert.equal(R.levelCount(data,'fridge'),3);
 assert.deepEqual([...R.placements(data)],initial);
 assert.equal(R.shelfSlots(data,'fruits',4).occupied.size,0);
 assert.equal(R.slotMove(data,'b','legumes',4,1),null);
 assert.equal(R.move(data,'b','legumes',4),null);
 assert.equal(R.changeShelf(data,'fridge','add')['fridge:4'],3);
 data=apply(data,R.slotMove(data,'a','fruits',4,3));
 data=JSON.parse(JSON.stringify(data)).map(p=>({...p,shelfPlacement:R.normalize(p.shelfPlacement),rayonLayout:R.layoutValue(p.rayonLayout)}));
 assert.equal(R.shelfSlots(data,'fruits',4).occupied.get(4),'a');
 assert.equal(R.shelfSlots(data,'fruits',1).slots.get(4),'b');
 assert.equal(data[0].qty,2);
 assert.equal(data[0].stock,10);
 assert.equal(R.changeShelf(data,'fruits','remove'),null);
 data[0].status='paused';
 assert.equal(R.changeShelf(data,'fruits','remove'),null);
 data=apply(data,R.removeSlot(data,'a'));
 const shorter=R.changeShelf(data,'fruits','remove');
 assert.equal(shorter['fruits:4'],undefined);
 assert.equal(shorter['fruits:3'],11);
 assert.equal(shorter['legumes:1'],8);
});
test('Dynamic shelf layout rejects invalid destinations and preserves imported placements',()=>{
 assert.equal(R.changeShelf([],'fruits','add'),null);
 let data=[product('a',1,2,'fridge',4)];
 assert.equal(R.levelCount(data,'fridge'),4);
 assert.equal(R.changeShelf(data,'fridge','remove'),null);
 assert.equal(R.normalize({zone:'fruits',level:R.MAX_LEVELS+1,order:0}),null);
 assert.equal(R.changeShelf(data,'unplaced','add'),null);
 assert.equal(R.changeShelf(data,'other','add'),null);
 assert.equal(R.hasLevel(data,'fridge',3.5),false);
 const valid=R.layoutValue({'fruits:4':3,'fruits:5':0,'fruits:6':2.5,'legumes:4':3001,'fridge:04':1,'libre:7:2':9,'unplaced:4':2,'fridge:999':1});
 assert.deepEqual({...valid},{'fruits:4':3});
 for(let n=4;n<=R.MAX_LEVELS;n++){
  data[0].rayonLayout=R.changeShelf(data,'libre','add');
  assert.equal(R.levelCount(data,'libre'),n);
 }
 assert.equal(R.changeShelf(data,'libre','add'),null);
 assert.equal(R.levelCount(data,'fridge'),4);
});
test('Adding an empty shelf creates a single history entry for the face',()=>{
 const js=read('freshdesk-history.js');
 const diff=runInNewContext(js.slice(js.indexOf('function diff('),js.indexOf('function dateLabel('))+'\ndiff',{window:host});
 const data=[product('a',1),product('b',3)];
 const updated=data.map(p=>({...p,rayonLayout:R.changeShelf(data,'legumes','add')}));
 const changes=diff(data,updated);
 assert.equal(changes.length,1);
 assert.equal(changes[0].label,'Face A');
 assert.match(changes[0].description,/3 → 4 étagères/);
 assert.equal(diff(updated,JSON.parse(JSON.stringify(updated))).length,0);
});

function updatePlan(data,action){
 const plan=R.slotChange(data,action);
 assert.ok(plan,'valid position expected for '+JSON.stringify(action));
 assert.equal(R.applyPlan(data,plan),true);
}
test('Two separate baskets can share one product without changing orders or inventory',()=>{
 const data=[product('a',1,2),product('b',4)];
 updatePlan(data,{id:'a',duplicate:true,zone:'fruits',level:1,slot:6,span:3});
 assert.equal(data.length,2);
 assert.equal(data[0].stock,10);assert.equal(data[0].qty,2);
 assert.equal(data[0].shelfPlacement.slot,1);
 assert.equal(data[0].secondPlacement.slot,6);
 const saved=JSON.parse(JSON.stringify(data));
 const other=R.facings(saved).find(p=>p.secondaryOf==='a');
 const plan=R.shelfSlots(saved,'fruits',1);
 assert.equal(plan.occupied.get(2),'a');
 assert.equal(plan.slots.get(4),'b');
 assert.equal(plan.slots.get(6),other.id);assert.equal(plan.occupied.get(8),other.id);
 assert.equal(plan.widths.get(other.id),3);
 assert.equal(R.resizeShelf(saved,'fruits',1,7),null);
 assert.ok(R.applyPlan(saved,R.resizeShelf(saved,'fruits',1,8)));
 assert.equal(saved[0].secondPlacement.slot,6);
 updatePlan(saved,{id:other.id,zone:'fruits',level:1,slot:5,span:1});
 assert.equal(saved[0].shelfPlacement.slot,1);
 assert.equal(saved[0].secondPlacement.slot,5);
 assert.equal(saved[0].secondPlacement.span,undefined);
 updatePlan(saved,{id:'a',remove:true});
 assert.equal(saved[0].shelfPlacement.slot,5);assert.equal(saved[0].secondPlacement,null);
 assert.equal(R.shelfSlots(saved,'fruits',1).slots.get(5),'a');
 assert.equal(saved[0].stock,10);
});
test('A second facing protects its own shelf and can be removed or swapped independently',()=>{
 const data=[product('a',2),product('b',4,1,'legumes')];
 data[0].rayonLayout=R.changeShelf(data,'fridge','add');
 updatePlan(data,{id:'a',duplicate:true,zone:'fridge',level:4,slot:1});
 const other=R.facings(data).find(p=>p.secondaryOf==='a');
 assert.equal(R.changeShelf(data,'fridge','remove'),null);
 assert.equal(R.levelCount(data.map(p=>({...p,rayonLayout:{}})),'fridge'),4);
 updatePlan(data,{id:'b',zone:'fridge',level:4,slot:1});
 assert.equal(data[1].shelfPlacement.zone,'fridge');
 assert.equal(data[0].secondPlacement.zone,'legumes');
 assert.equal(data[0].secondPlacement.slot,4);
 assert.equal(data[0].shelfPlacement.zone,'fruits');
 updatePlan(data,{id:other.id,remove:true});
 assert.equal(data[0].secondPlacement,null);
 assert.equal(data[0].shelfPlacement.slot,2);
 assert.equal(data[0].qty,2);assert.equal(data[0].stock,10);
});
test('Duplication rejects overlapping, invalid, occupied and third positions',()=>{
 const data=[product('a',1,2),product('b',4)];
 const copy={id:'a',zone:'fruits',level:1,duplicate:true};
 for(const slot of [0,1,2,4,11,1.3])assert.equal(R.slotChange(data,{...copy,slot}),null);
 assert.equal(R.slotChange(data,{...copy,level:5,slot:1}),null);
 assert.equal(R.slotChange(data,{...copy,slot:3,span:2}),null);
 assert.equal(R.secondValue({zone:'fruits',level:1,slot:2,order:1},data[0].shelfPlacement),null);
 updatePlan(data,{...copy,slot:3});
 assert.equal(R.slotChange(data,{...copy,slot:6}),null);
 assert.equal(R.slotChange(data,{...copy,id:R.facings(data).at(-1).id,slot:6}),null);
 assert.equal(data.length,2);
});
test('Adding a second position to an automatic suggestion keeps its actual first cell and records history',()=>{
 const data=[{...product('a',2),shelfPlacement:null,status:'active'},product('b',1)];
 const suggested=R.shelfSlots(data,'fruits',1).slots;
 assert.equal(suggested.get(2),'a');
 updatePlan(data,{id:'a',duplicate:true,zone:'legumes',level:2,slot:2});
 assert.equal(data[0].shelfPlacement.slot,2);assert.equal(data[0].secondPlacement.level,2);
 const js=read('freshdesk-history.js');
 const diff=runInNewContext(js.slice(js.indexOf('function diff('),js.indexOf('function dateLabel('))+'\ndiff',{window:host});
 const first=data.map(p=>({...p,secondPlacement:null}));
 assert.match(diff(first,data)[0].description,/2ᵉ emplacement.*Face A.*2.*2/);
 assert.equal(diff(data,JSON.parse(JSON.stringify(data))).length,0);
});

test('Rayon: overview and search resolve the actual shelf, including gaps and suggestions',()=>{
 const data=[product('a',1,2),product('b',6),{id:'p',name:'Pêche',category:'Fruit',status:'active'}];
 const before=JSON.stringify(data),map=R.shelfMap(data);
 assert.equal(JSON.stringify(data),before);
 assert.equal(map.locations.get('p').suggested,true);
 assert.equal(map.locations.get('p').slot,3);
 const row=map.shelves.get('fruits')[0];
 assert.equal(row.slots.get(3),'p');
 assert.equal(row.occupied.get(2),'a');
 assert.equal(row.occupied.has(4),false);
 assert.equal(row.widths.get('a'),2);
 assert.equal(row.capacity,10);
 assert.equal(map.shelves.get('fridge').length,3);
});
test('Rayon: both addresses resolve to one product after a move to a new shelf',()=>{
 const data=[product('a',2,2)];
 updatePlan(data,{id:'a',duplicate:true,zone:'fruits',level:1,slot:8,span:2});
 const first=R.shelfMap(data);
 const [primary,copy]=first.byProduct.get('a');
 assert.equal(primary,'a');assert.equal(first.index.get(copy).secondaryOf,'a');
 assert.equal(first.locations.get(copy).slot,8);
 assert.equal(first.shelves.get('fruits')[0].slots.get(8),copy);
 data[0].rayonLayout=R.changeShelf(data,'fridge','add');
 updatePlan(data,{id:copy,zone:'fridge',level:4,slot:1,span:2});
 const next=R.shelfMap(JSON.parse(JSON.stringify(data)));
 assert.equal(next.byProduct.size,1);
 assert.equal(next.byProduct.get('a').length,2);
 assert.equal(next.shelves.get('fridge')[3].occupied.get(2),copy);
 assert.equal(next.shelves.get('fruits')[0].occupied.has(8),false);
 assert.equal(next.locations.get('a').slot,2);
 assert.equal(data[0].stock,10);assert.equal(data[0].qty,2);
});
test('Rayon: touch placement proposes only vacant starts that fit a whole basket',()=>{
 const data=[product('a',3,2),product('b',7,2)];
 const row=R.shelfMap(data).shelves.get('fruits')[0];
 assert.deepEqual([...R.freeStarts(row,2)],[1,5,9]);
 assert.deepEqual([...R.freeStarts(row,2,'a')],[1,2,5,9]);
 assert.deepEqual([...R.freeStarts(row,3)],[]);
 assert.deepEqual([...R.freeStarts(row,0)],[]);
 assert.deepEqual([...R.freeStarts(undefined,1)],[]);
 for(const width of [1,2,3,6,12]){
  for(const slot of R.freeStarts(row,width,'a')){
   assert.ok(R.slotChange(data,{id:'a',zone:'fruits',level:1,slot,span:width}));
  }
 }
});

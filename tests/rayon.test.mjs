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

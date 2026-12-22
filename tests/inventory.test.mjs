import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const window={};
for(const file of ['freshdesk-inventory.js','freshdesk-analytics-core.js','freshdesk-rayon-core.js']){
 runInNewContext(read(file),{window});
}
const I=window.FreshDeskInventory,html=read('index.html');
const product=(id,stock=0)=>({id,name:id,category:'Fruit',status:'active',unit:'Colis',stock,stockMin:0,stockEvents:[],qty:0});
const morning='2026-12-22T07:11:00.000Z',noon='2026-12-22T11:00:00.000Z',late='2026-12-22T22:55:00.000Z';
const tomorrow='2026-12-22T23:05:00.000Z';
test('Daily inventory uses Paris midnight including daylight saving time',()=>{
 assert.equal(I.day(late),'22/12/2026');
 assert.equal(I.day(tomorrow),'23/12/2026');
 assert.equal(I.day('2026-06-22T22:05:00.000Z'),'23/06/2026');
 assert.equal(I.label(morning,late),'Aujourd’hui à 08:11');
 assert.equal(I.label(morning,tomorrow),'22/12/2026 à 08:11');
 const p=product('A');p.countedAt=morning;
 assert.equal(I.summary([p],new Date(late)).checked.size,1);
 assert.equal(I.summary([p],new Date(tomorrow)).checked.size,0);
});
test('Only explicit counts are proof, including after older stock events roll off',()=>{
 const p={...product('A'),shelfUpdatedAt:morning,stockUpdatedAt:morning,
  stockEvents:[{at:morning,kind:'Inventaire'},{at:noon,kind:'Réception +2'}]};
 const s=I.summary([p],new Date(late));
 assert.equal(s.legacy,morning);assert.equal(s.last,null);assert.equal(s.complete,false);
 p.stockEvents.push({kind:'Comptage',at:noon});
 assert.equal(I.read(p).countedAt,noon);
 p.stockEvents.push({kind:'Changement unité',at:late});
 assert.equal(I.read(p).countedAt,null);
 p.countedAt=noon;p.stockEvents=[];
 assert.equal(I.read(p).countedAt,noon);
 p.stock=null;
 assert.equal(I.read(p).countedAt,null);
 p.stock=2;
 for(const invalid of ['bad date','2026-02-31T12:00:00Z',tomorrow]){
  p.countedAt=invalid;
  assert.equal(I.summary([p],new Date(late)).complete,false);
 }
});
test('Complete date persists into the next partial day. Recounting and extra positions never inflate the total',()=>{
 const a=product('A'),b=product('B'),off={...product('off'),status:'paused'};
 a.secondPlacement={zone:'fruits',level:2,slot:3,order:2};
 const list=[a,b,off];
 assert.equal(I.summary([off]).complete,false);
 I.record(list,a,morning); I.record(list,a,noon);
 const partial=I.summary(list,new Date(late));
 assert.equal(partial.checked.size,1);assert.equal(partial.total,2);
 assert.deepEqual([...partial.pending],['B']);assert.equal(partial.completeAt,null);
 I.record(list,b,noon);I.record(list,a,late);
 const done=I.summary(list,new Date(late));
 assert.equal(done.complete,true);assert.equal(done.completeAt,noon);assert.equal(done.last,late);
 I.record(list,off,tomorrow);I.record(list,b,tomorrow);
 const next=I.summary(list,new Date(tomorrow));
 assert.equal(next.completeAt,noon);assert.equal(next.complete,false);assert.equal(next.pending.size,1);
 assert.equal(I.summary([a],new Date(tomorrow)).completeAt,noon);
});
function slice(from,to){
 const start=html.indexOf(from),end=html.indexOf(to,start+1);
 assert.ok(start>=0&&end>start,'missing implementation of '+from);
 return html.slice(start,end);
}
function simulate(items){
 const handlers={},replies=[];
 const context={window:{...window,addEventListener:(key,handler)=>handlers[key]=handler,dispatchEvent:event=>replies.push(event.detail)},
  products:items,canEdit:()=>true,changed:()=>{},stockMessage:(ok,message)=>replies.push({ok,message}),
  saving:false,conflict:false,SEASONS:[],CustomEvent:class{constructor(type,options){this.detail=options.detail}}};
 const code=[slice('const validStockNumber=', 'const getLayout='),
  slice('function stockLog(', '// "Marquer envoyée"'),
  slice("window.addEventListener('fle:stock-commit'","// Rayon: placement"),
  'this.reload=()=>sanitize(JSON.parse(JSON.stringify(products)));'].join('\n');
 runInNewContext(code,context);
 const submit=(type,value,id=items[0].id)=>{
  handlers['fle:stock-commit']({detail:{type,id,value}});
  return replies.at(-1).ok;
 };
 return {submit,context};
}
test('An unchanged physical count, including zero, is stored after reload without an extra movement',()=>{
 const p=product('A'),q=product('B',null),{submit,context}=simulate([p,q]);
 assert.equal(submit('count',0),true);
 assert.equal(p.stock,0);assert.equal(p.stockEvents.at(-1).kind,'Comptage');
 assert.equal(p.stockEvents.at(-1).delta,0);assert.equal(p.analytics?.events?.length??0,0);
 assert.equal(submit('count','',q.id),false);
 assert.equal(submit('set',0,q.id),false);assert.equal(q.stock,null);
 assert.equal(submit('count',0,q.id),true);
 const loaded=context.reload(),s=I.summary(loaded);
 assert.equal(s.checked.size,2);assert.equal(s.completeAt,q.countedAt);
 assert.equal(loaded[0].countedAt,p.countedAt);
 assert.equal(loaded[1].stock,0);
});
test('Entries, exits, corrections and receiving an order never validate inventory and do not erase the actual count',()=>{
 const p=product('A'),{submit,context}=simulate([p]);
 assert.equal(submit('add',3),true);
 assert.equal(submit('remove',1),true);
 assert.equal(submit('waste',1),true);
 assert.equal(submit('set',4),true);
 assert.equal(p.stockEvents.at(-1).kind,'Correction');
 p.qty=2;assert.equal(submit('receive'),true);assert.equal(p.stock,6);
 assert.equal(I.summary(context.reload()).last,null);
 assert.equal(submit('count',3),true);
 const last=p.countedAt;
 assert.equal(p.analytics.events.at(-1).type,'inventory');
 assert.equal(p.stock,3);assert.equal(submit('add',4),true);
 assert.equal(p.stock,7);assert.equal(I.summary(context.reload()).last,last);
});
test('Read-only, saving, conflict and invalid quantities leave the count untouched',()=>{
 const p=product('A'),{submit,context}=simulate([p]);
 context.saving=true;assert.equal(submit('count',2),false);
 context.saving=false;context.conflict=true;assert.equal(submit('count',2),false);
 context.conflict=false;context.canEdit=()=>false;assert.equal(submit('count',2),false);
 context.canEdit=()=>true;
 for(const bad of [null,undefined,-1,1.5,1000001,' '])assert.equal(submit('count',bad),false);
 assert.equal(p.stock,0);assert.equal(p.stockEvents.length,0);assert.equal(I.read(p).countedAt,null);
});
test('Inventory module is included in the offline shell at the same version',()=>{
 const url=html.match(/src="(freshdesk-inventory.js\?v=[0-9.]+)"/)?.[1];
 assert.ok(url&&read('freshdesk-sw.js').includes(url));
});

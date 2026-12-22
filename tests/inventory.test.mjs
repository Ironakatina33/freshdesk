import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const window={};
for(const file of ['freshdesk-inventory.js','freshdesk-orders.js','freshdesk-analytics-core.js','freshdesk-rayon-core.js']){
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
  products:items,orderDay:'',canEdit:()=>true,changed:()=>{},stockMessage:(ok,message)=>replies.push({ok,message}),
  saving:false,conflict:false,SEASONS:[],CustomEvent:class{constructor(type,options){this.detail=options.detail}}};
 const code=[slice('const validStockNumber=', 'const getLayout='),
  slice('function stockLog(', '// "Marquer envoyée"'),
  slice("window.addEventListener('fle:stock-commit'","// Rayon: placement"),
  'this.reload=()=>sanitize(JSON.parse(JSON.stringify(products)));'].join('\n');
 runInNewContext(code,context);
 context.rememberOrder=day=>{context.orderDay=day};
 const submit=(type,value,id=items[0].id,extra={})=>{
  handlers['fle:stock-commit']({detail:{type,id,value,...extra}});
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

test('A batch confirms the remaining known active quantities once without a stock movement',()=>{
 const a=product('A',0),b=product('B',6),c=product('C',2),paused={...product('D',5),status:'paused'};
 b.secondPlacement={zone:'fruits',level:2,slot:3,order:2};
 const list=[a,b,c,paused],{submit,context}=simulate(list);
 assert.equal(submit('count',2,c.id),true);
 const earlier=c.countedAt;
 const {token,ready,missing}=I.batch(list);
 assert.deepEqual(Array.from(ready,p=>p.id),['A','B']);assert.equal(missing.length,0);
 assert.equal(submit('confirm-counts',null,a.id,{token}),true);
 assert.equal(submit('confirm-counts',null,a.id,{token}),false);
 assert.equal(a.countedAt,b.countedAt);assert.equal(c.countedAt,earlier);
 assert.equal(a.stockUpdatedAt,undefined);
 assert.equal(c.stockEvents.length,1);assert.equal(paused.stockEvents.length,0);
 const saved=context.reload();
 assert.deepEqual(Array.from(saved,p=>p.stock),[0,6,2,5]);
 const daily=I.summary(saved);
 assert.equal(daily.checked.size,3);assert.equal(daily.complete,true);assert.equal(daily.completeAt,a.countedAt);
 for(const p of saved.slice(0,2)){
  assert.equal(p.stockEvents.length,1);assert.equal(p.stockEvents[0].kind,'Comptage');
  assert.equal(p.stockEvents[0].delta,0);assert.equal(p.analytics.events.length,0);
 }
});
test('Unknown is distinct from zero and a partial batch cannot mark the day complete',()=>{
 const missing=product('X',null),zero=product('Y',0),list=[missing,zero];
 assert.equal(I.batch([missing]).ready.length,0);
 assert.equal(I.confirmBatch([missing],I.batch([missing],new Date(morning)).token,noon),null);
 const {token}=I.batch(list,new Date(morning));
 assert.ok(I.confirmBatch(list,token,noon));
 assert.equal(zero.countedAt,noon);assert.equal(missing.countedAt,undefined);
 const s=I.summary(list,new Date(late));
 assert.equal(s.complete,false);assert.equal(s.completeAt,null);assert.deepEqual([...s.pending],['X']);
});
test('A batch review expires on another edit, a change of day, a conflict or loss of access',()=>{
 const list=[product('A'),product('B',4)],{context,submit}=simulate(list);
 const {token}=I.batch(list);
 const validate=()=>submit('confirm-counts',null,'A',{token});
 context.saving=true;assert.equal(validate(),false);
 context.saving=false;context.conflict=true;assert.equal(validate(),false);
 context.conflict=false;context.canEdit=()=>false;assert.equal(validate(),false);
 context.canEdit=()=>true;list[1].stock=8;assert.equal(validate(),false);
 assert.equal(I.confirmBatch(list,I.batch(list,new Date(late)).token,tomorrow),null);
 assert.ok(list.every(p=>!p.countedAt&&p.stockEvents.length===0));
});
test('Receiving one dated order is atomic, cannot be replayed and leaves the next delivery open',()=>{
 const w='2026-12-23',f='2026-12-25',a=product('A',5),b=product('B',null);
 const list=[a,b],{context,submit}=simulate(list);
 const orders=window.FreshDeskOrders;
 orders.setQty(a,w,4);orders.setQty(a,f,5);orders.setQty(b,w,1);
 orders.track(a,w,'ordered');orders.track(a,f,'ordered');context.orderDay=w;
 const receive=orderDay=>submit('receive',null,'A',{orderDay});
 assert.equal(receive(f),false);assert.equal(receive(w),false);assert.equal(a.stock,5);
 b.stock=0;assert.equal(receive(w),true);assert.equal(receive(w),false);
 const saved=context.reload();
 assert.equal(saved[0].stock,9);assert.equal(saved[1].stock,1);
 assert.equal(context.orderDay,'');assert.deepEqual([...orders.dates(saved)],[f]);
 assert.equal(orders.line(saved[0],f).qty,5);assert.equal(orders.line(saved[0],f).sentQty,5);
 assert.equal(saved[0].qty,0);assert.match(saved[0].stockEvents.at(-1).note,/Mercredi 23 décembre/);
 assert.equal(I.summary(saved).last,null);
});

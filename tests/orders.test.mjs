import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const window={};
for(const file of ['freshdesk-analytics-core.js','freshdesk-orders.js']){
 runInNewContext(read(file),{window});
}
const O=window.FreshDeskOrders,A=window.FreshDeskAnalytics;
const wed='2026-12-23',fri='2026-12-25',sat='2026-12-26';
function product(id,qty=0,status='active'){
 const p={id,name:id,unit:'Colis',category:'Fruit',stock:5,status,qty};
 p.analytics=A.normalize(p);
 return p;
}
test('Paris calendar and French labels work across daylight saving and year boundaries',()=>{
 assert.equal(O.today(new Date('2026-12-31T23:15:00Z')),'2027-01-01');
 assert.equal(O.today(new Date('2026-06-22T22:15:00Z')),'2026-06-23');
 assert.equal(O.label(wed),'Mercredi 23 décembre 2026');
 assert.equal(O.label(fri,true),'Ven. 25 déc.');
 assert.equal(O.label(''),'Sans date');
 for(const bad of ['','foo','2026-02-29','2026-13-01','2026-12-3','2026-01-02T00:00:00Z',null]){
  assert.equal(O.validDate(bad),false);
 }
 const clean=O.normalize({invalid:{qty:1},[wed]:{qty:-1},[fri]:{qty:2.5},[sat]:{qty:0}});
 assert.deepEqual(Object.keys(clean),[sat]);
});
test('Date a legacy basket then copy, edit and move one date without touching other orders',()=>{
 const a=product('A',4),b=product('B',0),c=product('C',2,'paused'),list=[a,b,c];
 O.plan(list,'',wed,'move');
 assert.equal(a.qty,0);assert.equal(c.qty,2);assert.equal(O.line(c,wed).qty,0);
 assert.equal(O.project(a,wed).qty,4);assert.equal(O.summary(list,wed).count,1);
 O.plan(list,wed,fri,'copy');
 assert.equal(O.setQty(a,fri,5),true);assert.equal(O.setQty(b,fri,2),true);
 assert.equal(O.summary(list,fri).count,2);assert.equal(O.line(a,wed).qty,4);
 assert.equal(O.setQty(b,fri,-1),false);
 const before=JSON.stringify(list);
 assert.throws(()=>O.plan(list,wed,fri,'move'),/déjà prévue/);
 assert.throws(()=>O.plan(list,'','2026-02-29','new'));
 assert.throws(()=>O.plan(list,sat,'2026-12-29','copy'));
 assert.equal(JSON.stringify(list),before);
 O.plan(list,wed,sat,'move');
 assert.deepEqual([...O.dates(list)],[fri,sat]);
 assert.equal(O.line(a,sat).qty,4);assert.equal(O.line(a,fri).qty,5);
 assert.equal(a.stock,5);assert.equal(a.analytics.events.length,0);
});
test('Empty orders survive the JSON roundtrip, reset and product removal until deleted',()=>{
 const list=[product('A',3),product('B')];
 O.plan(list,'',fri,'new');O.plan(list,'',wed,'new');
 assert.equal(list[0].qty,3);assert.equal(O.summary(list,fri).count,0);
 O.setQty(list[1],wed,4);O.clear(list,wed);
 const data=JSON.parse(JSON.stringify(list));
 for(const p of data)p.deliveryOrders=O.normalize(p.deliveryOrders);
 assert.deepEqual([...O.dates(data)],[wed,fri]);assert.equal(O.summary(data,wed).count,0);
 const days=O.dates(data);data.shift();O.keepDates(data,days);O.clear(data,wed,true);
 assert.deepEqual([...O.dates(data)],[fri]);
});
test('Sent snapshots, cancellation, receipts and statistics stay independent for the same product',()=>{
 const a=product('A',2),list=[a];O.track(a,'','ordered');
 O.plan(list,'',wed,'copy');O.setQty(a,wed,4);O.track(a,wed,'ordered');
 O.plan(list,wed,fri,'copy');
 assert.equal(O.line(a,fri).sentQty,0);assert.equal(O.line(a,fri).lastSentAt,null);
 assert.equal(O.setQty(a,fri,5),true);O.track(a,fri,'ordered');O.track(a,fri,'ordered');
 assert.equal(O.summary(list,wed).sent,1);assert.equal(O.summary(list,fri).sent,1);
 assert.equal(O.setQty(a,wed,3),false);assert.throws(()=>O.clear(list,wed,true));
 assert.throws(()=>O.plan(list,wed,fri,'move'),/déjà prévue/);
 assert.equal(a.analytics.months[0].ordered,11);assert.equal(a.stock,5);
 O.track(a,fri,'cancel');assert.equal(a.analytics.months[0].ordered,6);
 assert.equal(O.line(a,wed).sentQty,4);assert.equal(O.line(a,fri).qty,5);
 O.track(a,wed,'received');assert.equal(a.stock,9);assert.equal(a.analytics.months[0].received,4);
 assert.equal(a.analytics.sentQty,2);assert.equal(a.qty,2);
 assert.equal(O.line(a,wed).qty,0);assert.equal(O.line(a,wed).sentQty,0);
 assert.equal(O.line(a,fri).qty,5);assert.equal(O.line(a,fri).sentQty,0);
 assert.equal(a.analytics.lots.reduce((sum,l)=>sum+l.remaining,0),9);
 assert.match(a.analytics.events.at(-1).note,/Mercredi 23/);
});
test('The review signature tracks source edits and the presence of other dates',()=>{
 const a=product('A',3),list=[a],initial=O.signature(list,'');
 O.plan(list,'',wed,'new');assert.notEqual(O.signature(list,''),initial);
 const before=O.signature(list,wed);O.setQty(a,wed,2);assert.notEqual(O.signature(list,wed),before);
});
test('Delivery assets in the PWA match the application',()=>{
 const html=read('index.html'),shell=read('freshdesk-sw.js');
 for(const file of ['freshdesk-orders.js','freshdesk-deliveries.js','freshdesk-deliveries.css']){
  const url=html.split('"').find(s=>s.startsWith(file+'?v='));
  assert.ok(url&&shell.includes('./'+url),file);
 }
});

test('Dating or rescheduling a previously sent basket keeps the original timestamp and one ledger entry',()=>{
 const a=product('A',4),b=product('B',1),list=[a,b];
 O.track(a,'','ordered');
 const firstStamp=a.analytics.lastSentAt;
 O.plan(list,'',wed,'move');
 assert.equal(a.qty,0);assert.equal(a.analytics.sentQty,0);assert.equal(a.analytics.lastSentAt,null);
 assert.equal(O.line(a,wed).lastSentAt,firstStamp);
 assert.equal(O.summary(list,wed).count,2);assert.equal(O.summary(list,wed).sent,1);
 O.plan(list,wed,fri,'copy');
 assert.equal(O.line(a,fri).sentQty,0);
 O.plan(list,wed,sat,'move');
 assert.equal(O.line(a,sat).sentQty,4);assert.equal(O.line(a,sat).lastSentAt,firstStamp);
 assert.deepEqual([...O.dates(list)],[fri,sat]);
 assert.equal(O.line(b,sat).qty,1);assert.equal(O.line(b,sat).sentQty,0);
 assert.equal(a.analytics.events.length,1);assert.equal(a.analytics.months[0].ordered,4);
 assert.equal(a.stock,5);
 O.track(a,sat,'cancel');
 assert.equal(a.analytics.months[0].ordered,0);assert.equal(O.line(a,fri).qty,4);
});
test('A mismatched sent snapshot cannot partially move a basket',()=>{
 const a=product('A',3),b=product('B',2),list=[a,b];
 O.track(b,'','ordered');b.qty=4;
 const before=JSON.stringify(list);
 assert.throws(()=>O.plan(list,'',wed,'move'),/envoi enregistré/);
 assert.equal(JSON.stringify(list),before);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('Navigation, including styles and dependent modules, is available offline at matching versions',()=>{
 const html=read('index.html'),sw=read('freshdesk-sw.js');
 for(const resource of ['hub/index.html','hub/preparation.html']){
  const motion=read(resource).split('"').find(u=>u.includes('portal-motion.css?v='));
  assert.ok(motion && sw.includes('./hub/'+motion.replace(/^\.\//,'')));
 }
 for(const name of ['navigation.js','navigation.css','v5.js','ui.js','rayon.js','stock.js']){
  const url=html.split('"').find(s=>s.startsWith('freshdesk-'+name+'?v='));
  assert.ok(url&&sw.includes("'./"+url+"'"),name);
  if(name.endsWith('.js'))assert.doesNotThrow(()=>new Script(read('freshdesk-'+name)));
 }
 assert.ok(html.indexOf('freshdesk-navigation.js')<html.indexOf('freshdesk-stock.js'));
});

test('The navigation controller respects motion settings and does not persist business data',()=>{
 const css=read('freshdesk-navigation.css'),js=read('freshdesk-navigation.js');
 assert.match(css,/prefers-reduced-motion:no-preference/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(js,/prefers-reduced-motion: reduce/);
 assert.doesNotMatch(js,/localStorage|sessionStorage|supabase|\.rpc\(|\.submit\(|fetch\(/);
 assert.match(read('index.html'),/id="navigationStatus"[^>]+role="status"/);
});

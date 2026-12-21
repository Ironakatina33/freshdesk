import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true});
const base='http://127.0.0.1:8080';
try{
 for(const viewport of [{width:1440,height:900},{width:390,height:844},{width:320,height:740}]){
  const mobile=viewport.width<701;
  const context=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  // Local fixture only, no production database access.
  await page.route('**/*',route=>{const url=route.request().url();if(!url.startsWith(base+'/'))return route.abort();if(url.endsWith('/config.js'))return route.fulfill({contentType:'application/javascript',body:'window.FRESHDESK_CONFIG={};'});return route.continue()});
  await page.addInitScript(()=>{
   if(localStorage.getItem('freshdesk-products'))return;
   const entries=[['Pêche','Fruit','paused',0],['Pêche bio','Fruit','active',0],['Tomate','Légume','paused',0],['Courgette','Légume','active',100]];
   localStorage.setItem('freshdesk-products',JSON.stringify(entries.map(([name,category,status,shelfFill],i)=>({
    id:'sample-'+i,name,category,status,shelfFill,stock:i===3?5:0,qty:0,unit:'Colis'
   }))));
  });
  await page.goto(base+'/',{waitUntil:'domcontentloaded'});
  await page.locator('#resultCount').waitFor();
  await page.waitForFunction(()=>document.querySelector('#syncTitle')?.textContent==='Mode local');
  async function check(label){const dimensions=await page.evaluate(()=>({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));assert.ok(dimensions.scroll<=dimensions.w+2,viewport.width+' '+label+' page overflow '+JSON.stringify(dimensions));assert.deepEqual(errors,[],viewport.width+' '+label+' JavaScript errors')}
  await check('catalogue');
  if(mobile){await page.locator('#fleMobileMore').click();await page.locator('#fleMoreDialog[open]').waitFor();await page.locator('#fleMoreClose').click()}
  const nav=mobile?'.fle-mobile-nav':'.side';
  await page.locator(nav+' [data-stock-open]').click();await page.locator('#fleStockPanel').waitFor({state:'visible'});await check('stock');
  await page.locator('#fleStockCategoryFilter').selectOption('Fruit');
  await page.locator('#fleStockStatusFilter').selectOption('paused');
  await page.locator('#fleStockFilter').selectOption('low');
  await page.locator('#fleStockShelfFilter').selectOption('empty');
  await page.locator('#fleStockSearch').fill('peche');
  const rows=page.locator('#fleStockRows .fle-stock-item');
  assert.equal(await rows.count(),1);
  assert.match(await rows.innerText(),/En pause/);
  assert.equal(await page.locator('#fleStockCount').innerText(),'1 produit sur 4');
  await page.locator('#fleStockCategoryFilter').selectOption('Légume');
  assert.equal(await rows.count(),0);
  await page.locator('#fleStockReset').click();
  assert.equal(await rows.count(),4);
  await page.locator('#fleStockCategoryFilter').selectOption('Légume');
  await page.locator('#fleStockStatusFilter').selectOption('active');
  assert.equal(await rows.count(),1);
  assert.match(await rows.innerText(),/Courgette/);
  await check('filtered stock');
  await page.locator(nav+' [data-rayon-open]').click();await page.locator('#rayonIsland').waitFor({state:'visible'});await check('island');
  await page.locator('#rayonIsland .island-face-head').first().click();await page.locator('.rayon-elevation').waitFor({state:'visible'});assert.equal(await page.locator('.elevation-shelf').count(),3);
  await page.locator('#rayonAddShelf').click();
  const extra=page.locator('[data-shelf-level="4"]');
  assert.equal(await extra.locator('.slot-empty').count(),6);
  await extra.locator('.slot-empty').first().click();
  await page.locator('.slot-pick').filter({hasText:'Courgette'}).click();
  assert.equal(await extra.locator('.rayon-remove-shelf').count(),0);
  assert.match(await extra.innerText(),/Courgette/);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator(nav+' [data-rayon-open]').click();
  await page.locator('#rayonIsland .island-face-head').first().click();
  assert.equal(await page.locator('.elevation-shelf').count(),4);
  assert.match(await extra.innerText(),/5 Colis en réserve/);
  await check('saved shelf');
  await page.locator('[data-rayon-zoom=compact]').click();assert.equal(await page.locator('#fleRayonPanel').getAttribute('data-zoom'),'compact');await check('shelf compact');
  await page.locator('#fleThemeBtn').click();assert.equal(await page.locator('html').getAttribute('data-fle-theme'),'dark');await check('dark shelf');
  await page.locator('#rayonFocusBack').click();await page.locator('#rayonIsland').waitFor({state:'visible'});await page.locator('#islandFridge').click();await page.locator('.dlc-module').waitFor({state:'visible'});await check('fridge');
  assert.equal(await page.locator('.elevation-shelf').count(),3);
  await page.locator('#rayonAddShelf').click();
  assert.equal(await extra.locator('.slot-empty').count(),3);
  page.once('dialog',dialog=>dialog.accept());
  await extra.locator('.rayon-remove-shelf').click();
  assert.equal(await page.locator('.elevation-shelf').count(),3);
  await page.locator(nav+' [data-view=order]').click();await page.locator('#viewTitle').waitFor({state:'visible'});assert.equal(await page.locator('#viewTitle').textContent(),'Ma commande');await check('order');
  await context.close();console.log('PASS '+viewport.width+'px: catalogue, stock, island, shelf zoom, dark, fridge, order'+(mobile?', mobile menu':''));
 }
}finally{await browser.close()}

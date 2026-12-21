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
  if(mobile){
   const columns=await page.locator(nav).evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
   assert.equal(columns,5,'All five destinations share the full width');
  }
  for(const layout of ['cards','table','list']){
   await page.locator('[data-layout='+layout+']').click();
   assert.equal(await page.locator('.product-name').count(),4);
   await check('catalogue '+layout);
  }
  await page.locator('#filtersBtn').click();
  await page.locator('#status').selectOption('active');
  await page.locator('#filtersBtn').click();
  await page.locator('#search').fill('courgette');
  assert.equal(await page.locator('.list-line').count(),1);
  await page.locator('.product-name').click();
  await page.locator('#fleInsightsEdit').click();
  assert.equal(await page.locator('#productForm [name=name]').inputValue(),'Courgette');
  await page.locator('#closeEdit').click();
  await page.locator('[data-qty=plus]').click();
  await page.locator(mobile?'#cartShortcut':nav+' [data-view=order]').click();
  assert.equal(await page.locator('#search').inputValue(),'');
  assert.equal(await page.locator('#status').inputValue(),'all');
  assert.equal(await page.locator('[data-qty-input]').inputValue(),'1');
  await page.locator('#orderActions').click();
  assert.ok(await page.locator('#fleStockMarkSent').isVisible());
  await page.locator('#closeOrder').click();
  await check('order with quantity');
  await page.locator('[data-qty=minus]').click();
  assert.ok(await page.locator('#emptyAction').isVisible());
  await page.locator('#emptyAction').click();
  assert.equal(await page.locator('#search').inputValue(),'courgette');
  assert.equal(await page.locator('#status').inputValue(),'active');
  await page.locator('#resetResults').click();
  assert.equal(await page.locator('.list-line').count(),4);
  await page.locator(nav+' [data-stock-open]').click();await page.locator('#fleStockPanel').waitFor({state:'visible'});await check('stock');
  const stockColumns=await page.locator('.fle-stock-filters').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
  assert.equal(stockColumns,mobile?2:4,'Filters must have room for the label');
  await page.locator('[data-inventory=low]').click();
  assert.equal(await page.locator('#fleStockFilter').inputValue(),'low');
  await page.locator('[data-inventory=low]').click();
  assert.equal(await page.locator('#fleStockFilter').inputValue(),'all');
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
  await page.locator('#fleRayonSearch').fill('courgette');
  await page.locator('#rayonOverview').waitFor({state:'hidden'});
  assert.equal(await page.locator('#rayonBoard .rayon-product').count(),1);
  await page.locator('#rayonBoard .locate').click();
  await page.locator('.elevation-slot .targeted').waitFor();
  assert.match(await page.locator('.targeted').innerText(),/Courgette/);
  await page.locator('#rayonFocusBack').click();
  assert.equal(await page.locator('#fleRayonSearch').inputValue(),'courgette');
  await page.locator('#rayonShowAll').click();
  assert.equal(await page.locator('#rayonIsland .mini-row').count(),12);
  assert.ok(await page.locator('#rayonIsland').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await page.locator('#rayonIsland .island-face-head').first().click();await page.locator('.rayon-elevation').waitFor({state:'visible'});assert.equal(await page.locator('.elevation-shelf').count(),3);
  await page.locator('#rayonAddShelf').click();
  const extra=page.locator('[data-shelf-level="4"]');
  assert.equal(await extra.locator('.slot-empty').count(),6);
  await extra.locator('.slot-empty').first().click();
  await page.locator('.slot-pick').filter({hasText:'Courgette'}).click();
  assert.equal(await extra.locator('.rayon-remove-shelf').count(),0);
  assert.match(await extra.innerText(),/Courgette/);
  // The same reference can be shown twice without cloning its stock.
  await extra.locator('.slot-empty').first().click();
  await page.locator('#rayonCopyHere').click();
  await page.locator('.slot-pick').filter({hasText:'Courgette'}).click();
  assert.equal(await extra.locator('.rayon-product').count(),2);
  assert.equal(await extra.locator('.slot-empty').count(),4);
  assert.match(await page.locator('#rayonFocusInfo').innerText(),/1 réf\./);
  await check('second position');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator(nav+' [data-rayon-open]').click();
  await page.locator('#rayonIsland .island-face-head').first().click();
  assert.equal(await page.locator('.elevation-shelf').count(),4);
  assert.match(await extra.innerText(),/5 Colis en réserve/);
  const secondary=extra.locator('[data-occurrence="2"]');
  assert.equal(await secondary.count(),1);
  assert.match(await secondary.innerText(),/Courgette/);
  await secondary.click();
  await page.locator('[data-section=dlc]').click();
  assert.ok(await page.locator('#rayon-details-dlc').isVisible());
  await page.locator('[data-section=placement]').click();
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('.remove-position').click();
  assert.equal(await extra.locator('.rayon-product').count(),1);
  await extra.locator('.rayon-product').click();
  await page.locator('#rayonAddPosition').click();
  await page.locator('#rayon-details-placement .rayon-primary').click();
  assert.equal(await secondary.count(),1);
  await secondary.click();
  await page.locator('.rayon-detail-actions button').filter({hasText:'Statistiques'}).click();
  assert.equal(await page.locator('#fleInsightsProduct').innerText(),'Courgette');
  await page.locator('.fle-insights-header .fle-insights-close').click();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('freshdesk-products')).filter(p=>p.name==='Courgette'&&p.stock===5&&p.secondPlacement).length),1);
  await check('saved shelf');
  await page.locator('[data-rayon-zoom=compact]').click();assert.equal(await page.locator('#fleRayonPanel').getAttribute('data-zoom'),'compact');await check('shelf compact');
  await page.locator('#fleThemeBtn').click();assert.equal(await page.locator('html').getAttribute('data-fle-theme'),'dark');await check('dark shelf');
  await page.locator('#rayonFocusBack').click();
  await page.locator('#fleRayonSearch').fill('courgette');
  const locations=page.locator('#rayonBoard .locate');
  await locations.nth(1).waitFor();
  assert.equal(await locations.count(),2);
  assert.equal(await page.locator('#rayonBoard .rayon-result').count(),1);
  await locations.nth(1).click();
  assert.equal(await extra.locator('.targeted').getAttribute('data-occurrence'),'2');
  await secondary.click();
  await page.locator('#rayonPlaceVisually').click();
  await page.locator('[data-pick-face="fruits"]').click();
  await page.locator('#cancelPlacement').click();
  assert.equal(await extra.locator('.rayon-product').count(),2);
  await secondary.click();
  await page.locator('#rayonPlaceVisually').click();
  await page.locator('[data-pick-face="fruits"]').click();
  await check('touch placement');
  if(mobile){
   const firstRow=page.locator('[data-shelf-level="1"]');
   await firstRow.locator('.shelf-ruler input').press('End');
   await page.waitForFunction(()=>document.querySelector('[data-shelf-level="1"] .elevation-scroll').scrollLeft>0);
   assert.equal(await firstRow.locator('.rayon-product').count(),1);
  }
  await page.locator('[data-shelf-level="2"] .eligible').last().click();
  const destination=page.locator('[data-shelf-level="2"] [data-cell="6"] .targeted');
  assert.equal(await destination.getAttribute('data-occurrence'),'2');
  assert.ok(await destination.evaluate(el=>{
   const tile=el.getBoundingClientRect(),track=el.closest('.elevation-scroll').getBoundingClientRect();
   return tile.left>=track.left-1&&tile.right<=track.right+1;
  }));
  await destination.click();
  await page.locator('#rayon-details-placement .locate').click();
  assert.equal(await extra.locator('.targeted').getAttribute('data-occurrence'),'1');
  assert.equal(await extra.locator('.rayon-product').count(),1);
  await page.locator('#rayonFocusBack').click();
  assert.match(await locations.nth(1).innerText(),/Face B · Étagère 2 · Case 6/);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('freshdesk-products')).filter(p=>p.name==='Courgette'&&p.stock===5&&p.secondPlacement?.slot===6).length),1);
  await page.locator('#rayonShowAll').click();
  await page.locator('#rayonIsland').waitFor({state:'visible'});await page.locator('#islandFridge').click();await page.locator('.dlc-module').waitFor({state:'visible'});await check('fridge');
  assert.equal(await page.locator('.elevation-shelf').count(),3);
  await page.locator('#rayonAddShelf').click();
  assert.equal(await extra.locator('.slot-empty').count(),3);
  page.once('dialog',dialog=>dialog.accept());
  await extra.locator('.rayon-remove-shelf').click();
  assert.equal(await page.locator('.elevation-shelf').count(),3);
  await page.locator(nav+' [data-view=order]').click();await page.locator('#viewTitle').waitFor({state:'visible'});assert.equal(await page.locator('#viewTitle').textContent(),'Ma commande');await check('order');
  await context.close();console.log('PASS '+viewport.width+'px: catalogue layouts, sheet, order filters, stock, island, two positions, shelf search, touch placement, shelf zoom, dark, fridge, order'+(mobile?', mobile menu':''));
 }
}finally{await browser.close()}

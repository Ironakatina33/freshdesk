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
  await page.route('**/*',route=>{const url=route.request().url();if(url==='https://planning.city-ornano.fr/api/hub/accounts/access')return route.fulfill({contentType:'application/json',headers:{'Access-Control-Allow-Origin':base,'Access-Control-Allow-Credentials':'true'},body:JSON.stringify({authenticated:true})});if(!url.startsWith(base+'/'))return route.abort();if(url.endsWith('/config.js'))return route.fulfill({contentType:'application/javascript',body:'window.FRESHDESK_CONFIG={};'});return route.continue()});
  await page.goto(base+'/',{waitUntil:'domcontentloaded'});
  await page.locator('#resultCount').waitFor();
  await page.waitForFunction(()=>document.querySelector('#syncTitle')?.textContent==='Mode local');
  async function check(label){const dimensions=await page.evaluate(()=>({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));assert.ok(dimensions.scroll<=dimensions.w+2,viewport.width+' '+label+' page overflow '+JSON.stringify(dimensions));assert.deepEqual(errors,[],viewport.width+' '+label+' JavaScript errors')}
  await check('catalogue');
  if(mobile){await page.locator('#fleMobileMore').click();await page.locator('#fleMoreDialog[open]').waitFor();await page.locator('#fleMoreClose').click()}
  const nav=mobile?'.fle-mobile-nav':'.side';
  await page.locator(nav+' [data-stock-open]').click();await page.locator('#fleStockPanel').waitFor({state:'visible'});await check('stock');
  await page.locator(nav+' [data-rayon-open]').click();await page.locator('#rayonIsland').waitFor({state:'visible'});await check('island');
  await page.locator('#rayonIsland .island-face-head').first().click();await page.locator('.rayon-elevation').waitFor({state:'visible'});assert.equal(await page.locator('.elevation-shelf').count(),3);
  await page.locator('[data-rayon-zoom=compact]').click();assert.equal(await page.locator('#fleRayonPanel').getAttribute('data-zoom'),'compact');await check('shelf compact');
  await page.locator('#fleThemeBtn').click();assert.equal(await page.locator('html').getAttribute('data-fle-theme'),'dark');await check('dark shelf');
  await page.locator('#rayonFocusBack').click();await page.locator('#rayonIsland').waitFor({state:'visible'});await page.locator('#islandFridge').click();await page.locator('.dlc-module').waitFor({state:'visible'});await check('fridge');
  await page.locator(nav+' [data-view=order]').click();await page.locator('#viewTitle').waitFor({state:'visible'});assert.equal(await page.locator('#viewTitle').textContent(),'Ma commande');await check('order');
  await context.close();console.log('PASS '+viewport.width+'px: catalogue, stock, island, shelf zoom, dark, fridge, order'+(mobile?', mobile menu':''));
 }
}finally{await browser.close()}

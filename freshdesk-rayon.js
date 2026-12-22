/* FreshDesk Rayon — uses the existing versioned catalogue and stock API. */
(function(){
"use strict";
const $=id=>document.getElementById(id),R=()=>window.FreshDeskRayon,E=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e},button=(txt,fn,cls="")=>{let b=E("button",cls,txt);b.type="button";b.onclick=fn;return b},fire=(name,detail)=>window.dispatchEvent(new CustomEvent(name,{detail}));
let state={products:[],server:false,admin:false,saving:false,conflict:false},open=false,selected=null,drag=null,mode="all",zoneFilter="all",onlyActive=false,mapMode=false,dialog,focusFace=false;const shelfScroll=new Map();let framePending=false;
let facingIndex=new Map();
const find=id=>facingIndex.get(id);
const referenceId=p=>p.secondaryOf||p.id;
const countRefs=items=>new Set(items.map(referenceId)).size;
const ordinal=p=>p.secondaryOf?2:p.secondPlacement?1:0;
const positionText=loc=>!loc||loc.zone==="unplaced"?"Non placé":(loc.zone==="fridge"?"Frigo":R().zones.find(z=>z.id===loc.zone)?.short)+" · Étagère "+loc.level+(loc.slot?" · Case "+loc.slot:"");
function identifyFacing(button,p){
 if(!ordinal(p))return;
 const mark=E("span","rayon-occurrence",ordinal(p)+"/2");
 mark.setAttribute("aria-label","Emplacement "+ordinal(p)+" sur 2");
 button.append(mark);
 button.dataset.occurrence=String(ordinal(p));
 button.title+=" · Emplacement "+ordinal(p)+" sur 2";
 button.setAttribute("aria-label",button.title);
}
const known=p=>p.stock!==null&&p.stock!==undefined&&Number.isFinite(Number(p.stock)),allowed=()=>!(state.server&&!state.admin)&&!state.saving&&!state.conflict;
function need(){if(state.server&&!state.admin){if(dialog?.open)dialog.close();$("adminBtn")?.click();return false}if(state.saving||state.conflict){alert("Attends la fin de la sauvegarde ou résous le conflit.");return false}return true}
const makeLabel=(txt,node)=>{let l=E("label","rayon-field");l.append(E("span","",txt),node);return l};
function select(options,value){let s=E("select");for(let [id,label] of options){let o=E("option","",label);o.value=id;s.append(o)}s.value=String(value);return s}
function levelsFor(zone){
 const count=R().levelCount(state.products,zone);
 return Array.from({length:count},(_,i)=>[i+1,"Étagère "+(i+1)+(i===0?" · Haut":i===count-1?" · Bas":"")]);
}
function changeShelf(zone,action,last){
 if(!need())return;
 if(action==="remove"&&!confirm("Retirer l’étagère "+last+" ? Elle est vide."))return;
 fire("fle:rayon-shelf",{zone,action,last});
 const count=R().levelCount(state.products,zone);
 if(count===last)return;
 const root=currentGrid()?.querySelector('[data-overview-zone="'+zone+'"]')||$("rayonBoard");
 const shelf=root.querySelector('[data-shelf-level="'+count+'"]');
 if(!shelf)return;
 shelf.focus({preventScroll:true});
 shelf.scrollIntoView({block:"center",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
}
const fridgeZone={id:"fridge",label:"Frigo intégré · Produits frais",icon:"❄"};
function productArt(p){let node=E("span","crate-icon");node.innerHTML=window.FreshUI.art(p);return node}
function fillClass(v){return v===0?"rf-empty":v===25?"rf-low":v===75?"rf-mid":v===100?"rf-full":"rf-unknown"}
function changeView(next){
 open=next;
 document.body.classList.toggle("fle-rayon-mode",open);
 document.querySelectorAll("[data-rayon-open]").forEach(b=>b.classList.toggle("active",open));
 if(open){
  document.querySelectorAll("[data-view],[data-stock-open]").forEach(b=>b.classList.remove("active"));
  resetFilters();
 }
}
let plan,placing=null,highlight=null,returnTo=null,queryHits=[],hitIndex=-1;
const zones=()=>[...R().zones,fridgeZone];
const zoneName=id=>id==="fridge"?"Frigo":R().zones.find(z=>z.id===id)?.short||"Non placé";
const modeNames={all:"Tous les produits",low:"À remplir",refill:"Réassort possible",blocked:"Réassort bloqué",empty:"Rayon vide",unknown:"À vérifier",unplaced:"Non placés"};
const query=()=>R().searchText($("fleRayonSearch").value);
const symbol=name=>{
 const paths={next:"m9 6 6 6-6 6",prev:"m15 6-6 6 6 6",arrow:"M5 12h14m-6-6 6 6-6 6",
  snow:"M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3M4 10l4-1-1-4M20 14l-4 1 1 4M4 14l4 1-1 4M20 10l-4-1 1-4",
  target:"M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  move:"M12 2v20M2 12h20M9 5l3-3 3 3m-6 14 3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3",
  copy:"M8 8h13v13H8zM15 5V3H3v12h2m6 0h7m-3-4v7"};
 const box=E("span","rayon-icon");
 box.innerHTML=paths[name]?`<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`:window.FreshUI.icon(name);
 return box;
};
function iconButton(name,label,fn,cls=""){
 const b=button("",fn,cls);
 b.title=label;b.setAttribute("aria-label",label);b.append(symbol(name));return b;
}
const currentView=()=>({zone:zoneFilter,mode,mapMode,q:$("fleRayonSearch").value,scroll:window.scrollY,highlight});
function setMode(value){
 mode=value;$("rayonFilter").value=value;
}
function closeFilters(){
 $("rayonFilters").hidden=true;$("rayonFilterToggle").setAttribute("aria-expanded","false");
}
function chooseFace(id,scroll=false){
 focusFace=id!=="all"&&id!=="unplaced";zoneFilter=id;$("rayonZone").value=id;
 if(mode==="unplaced"&&id!=="unplaced")setMode("all");
 highlight=null;hitIndex=-1;closeFilters();render();
 if(scroll){
  window.scrollTo({top:0,behavior:"instant"});
  if(placing){
   const first=$("rayonBoard").querySelector(".eligible")?.closest(".elevation-shelf");
   if(first&&first.dataset.shelfLevel!=="1")first.scrollIntoView({block:"start",behavior:"instant"});
  }else if(focusFace&&query()&&queryHits.length)showHit(1);
 }
}
function showHome(map=false){
 mapMode=map;
 returnTo=null;placing=null;
 $("fleRayonSearch").value="";setMode("all");chooseFace("all",true);
}
function restoreView(saved){
 if(!saved){showHome(mapMode);return}
 mapMode=saved.mapMode;
 $("fleRayonSearch").value=saved.q;setMode(saved.mode);chooseFace(saved.zone);
 if(saved.highlight)reveal(saved.highlight,false);
 window.scrollTo({top:saved.scroll,behavior:"instant"});
}
function reveal(id,scroll=true){
 if(currentGrid()){highlightGrid(id,scroll);return}
 const loc=plan.locations.get(id);
 if(!loc||loc.zone!==zoneFilter)return;
 const row=$("rayonBoard").querySelector('[data-shelf-level="'+loc.level+'"]');
 const tile=row?.querySelector('[data-cell="'+loc.slot+'"] .rayon-product');
 if(!tile)return;
 highlight=id;
 $("rayonBoard").querySelectorAll(".targeted").forEach(el=>el.classList.remove("targeted"));
 tile.classList.add("targeted");
 centerTile(tile);
 if(scroll){
  if(document.activeElement!==$("fleRayonSearch"))tile.focus({preventScroll:true});
  const top=row.getBoundingClientRect().top+window.scrollY-document.querySelector(".top").offsetHeight-$("rayonSticky").offsetHeight-9;
  window.scrollTo({top:Math.max(0,top),behavior:"instant"});
 }
}
function locate(id){
 const pos=plan.locations.get(id);
 if(!pos||pos.zone==="unplaced"){details(id);return}
 if(currentGrid()){highlightGrid(id);return}
 if(!focusFace)returnTo=currentView();
 const zone=!focusFace&&!mapMode?"all":pos.zone;
 $("fleRayonSearch").value="";setMode("all");chooseFace(zone,true);reveal(id);
}
function matches(p,loc,q){
 if(onlyActive&&p.status!=="active")return false;
 if(q&&!R().searchText([p.name,p.category,p.note].join(" ")).includes(q))return false;
 if(mode==="low")return p.status==="active"&&R().need(p);
 if(mode==="refill")return canRefill(p);
 if(mode==="blocked")return blockedRefill(p);
 if(mode==="empty")return p.shelfFill===0;
 if(mode==="unknown")return p.shelfFill==null;
 if(mode==="unplaced")return loc.zone==="unplaced";
 return true;
}
const canRefill=p=>p.status==="active"&&R().need(p)&&p.stock>0&&plan.locations.get(p.id)?.zone!=="unplaced";
const blockedRefill=p=>p.status==="active"&&R().need(p)&&!canRefill(p);
const byFill=(a,b)=>a.shelfFill-b.shelfFill||a.name.localeCompare(b.name,"fr",{numeric:true});
function ranked(a,b){
 if(mode==="blocked"||mode==="refill")return byFill(a,b);
 const score=p=>R().need(p)?(p.stock>0?0:4)+(p.shelfFill===0?0:1):p.shelfFill==null?6:8;
 return (mode==="low"?score(a)-score(b):0)||a.name.localeCompare(b.name,"fr",{numeric:true});
}
function card(p,loc){
 const b=button("",()=>details(p.id),"rayon-product "+fillClass(p.shelfFill));
 b.draggable=allowed()&&!placing;b.dataset.product=p.id;
 b.title=p.name+" · "+positionText(loc)+" · "+R().fillLabel(p.shelfFill);
 identifyFacing(b,p);
 if(loc.suggested)b.classList.add("suggested");
 const basket=productArt(p);basket.classList.add("rayon-basket");
 const fill=E("span","rayon-fill",R().fillLabel(p.shelfFill));
 const reserve=E("small","rayon-reserve",known(p)?p.stock+" "+p.unit+" en réserve":"Réserve à compter");
 const content=loc.span>1?E("span","wide-content"):b;
 content.append(basket,E("strong","rayon-name",p.name),fill,reserve);
 if(p.status==="paused")content.append(E("small","rayon-proposed","En pause"));
 else if(loc.suggested)content.append(E("small","rayon-proposed","Proposé"));
 if(content!==b)b.append(content);
 b.addEventListener("dragstart",e=>{
  if(!allowed()||placing){e.preventDefault();return}
  drag=p.id;e.dataTransfer.setData("text/plain",p.id);e.dataTransfer.effectAllowed="move";b.classList.add("dragging");
 });
 b.addEventListener("dragend",()=>{
  drag=null;b.classList.remove("dragging");
  document.querySelectorAll(".rayon-drop").forEach(x=>x.classList.remove("rayon-drop"));
 });
 return b;
}
function locationButton(id){
 const loc=plan.locations.get(id);
 if(!loc||loc.zone==="unplaced"){
  const b=button("Placer en rayon",()=>beginPlacement(id,false,R().widthValue(loc?.span)),"locate not-placed");
  b.prepend(symbol("plus"));return b;
 }
 const b=button("",()=>locate(id),"locate");
 const unit=loc.span>1?"Cases "+loc.slot+"–"+(loc.slot+loc.span-1):"Case "+loc.slot;
 b.append(symbol("target"),E("span","",zoneName(loc.zone)+" · Étagère "+loc.level+" · "+unit),symbol("next"));
 b.setAttribute("aria-label","Localiser "+find(id).name+" · "+positionText(loc));
 return b;
}
function resultRow(p){
 const row=E("article","rayon-result");
 const main=button("",()=>details(p.id),"rayon-product result-name "+fillClass(p.shelfFill));
 const text=E("span","result-copy");
 const stock=!known(p)?"Réserve à compter":p.stock===0?"Réserve vide":p.stock+" "+p.unit+" en réserve";
 text.append(E("strong","",p.name),E("small","",stock));
 if(blockedRefill(p)&&p.qty>0)text.append(E("small","",window.FreshDeskOrders.label(state.orderDay,true)+" · "+p.qty+" "+p.unit));
 if(p.status==="paused")text.append(E("small","rayon-proposed","En pause"));
 else if(plan.locations.get(p.id)?.suggested)text.append(E("small","rayon-proposed","Placement proposé"));
 main.append(productArt(p),text);row.append(main);
 const refill=canRefill(p);
 const status=button("",()=>details(p.id,refill?"refill":"placement"),"result-action "+fillClass(p.shelfFill));
 status.append(E("span","rayon-fill",R().fillLabel(p.shelfFill)));
 if(refill)status.append(E("small","","Réassort ›"));
 status.setAttribute("aria-label",(refill?"Réassort de ":"Remplissage de ")+p.name+" · "+R().fillLabel(p.shelfFill));
 row.append(status);
 for(const id of plan.byProduct.get(p.id)||[p.id])row.append(locationButton(id));
 return row;
}
function drawResults(board,products,q){
 const results=products.filter(p=>matches(p,plan.locations.get(p.id),q)).sort(ranked);
 const heading=E("div","rayon-results-head"),title=E("h2","",q?"Résultats":modeNames[mode]);
 const count=E("span","",window.FreshUI.count(results.length,"produit"));count.setAttribute("role","status");
 heading.append(title,count);board.append(heading);
 const list=E("div","rayon-result-list");
 for(const p of results)list.append(resultRow(p));
 if(!results.length){
  const empty=E("div","rayon-no-results");
  empty.append(symbol("search"),E("strong","","Aucun produit trouvé"),button("Effacer les filtres",()=>resetFilters()));
  list.append(empty);
 }
 board.append(list);
 if(mode==="all"&&q&&products.some(p=>R().dlcValue(p.shelfDlc).length&&R().searchText(p.name).includes(q)))board.append(dlcPanel(products,q));
}
// Each coloured strip follows the physical order and width of the baskets.
// Empty space stays empty, including when a filter hides a paused item.
function makeStrip(level){
 const strip=E("span","mini-row");strip.setAttribute("aria-hidden","true");strip.style.setProperty("--cells",level.capacity);
 for(const [slot,id] of level.slots){
  const p=find(id);if(!p)continue;
  const cell=E("i",p.status==="paused"?"rf-paused":fillClass(p.shelfFill));
  cell.style.gridColumn=slot+" / span "+level.widths.get(id);strip.append(cell);
 }
 return strip;
}
function shelfStrips(zone){
 const rows=E("span","mini-rows");rows.setAttribute("aria-hidden","true");
 for(const level of plan.shelves.get(zone))rows.append(makeStrip(level));
 return rows;
}
function openFace(id){
 returnTo=null;$("fleRayonSearch").value="";setMode("all");chooseFace(id,true);
}
function faceButton(zone,items){
 const b=button("",()=>openFace(zone.id),"island-face-head");
 b.dataset.zone=zone.id;
 const low=countRefs(items.filter(p=>p.status==="active"&&R().need(p))),refs=countRefs(items);
 const head=E("span","face-label");
 head.append(E("strong","",zone.short),symbol("next"));
 const art=E("span","face-fruit");art.setAttribute("aria-hidden","true");
 const varied=new Set();
 for(const p of items){
  const node=productArt(p),key=node.firstElementChild.className;
  if(node.firstElementChild.classList.contains("generic")||varied.has(key))continue;
  varied.add(key);art.append(node);if(varied.size===4)break;
 }
 if(!items.length)art.append(E("span","face-empty","Aucun produit"));
 else if(!art.childElementCount)art.append(productArt(items[0]));
 const numbers=E("span","face-numbers");
 numbers.append(E("span","",refs+" réf."));
 if(low)numbers.append(E("strong","",low+" à remplir"));
 b.append(head,art,shelfStrips(zone.id),numbers);
 const side=zone.id==="saison"?" · Vitrine":zone.id==="libre"?" · Magasin":"";
 b.setAttribute("aria-label",zone.short+side+" · "+refs+" références · "+low+" à remplir. Ouvrir les étagères");
 return b;
}
// The whole store is one vertical page. A shortcut scrolls to a section,
// never filtering the other faces out. The detailed plan remains optional.
const currentGrid=()=>$("rayonBoard").querySelector(".whole-rayon");
const summaryFill=v=>v===100?"Plein":v===75?"50–99 %":v===25?"< 50 %":v===0?"Vide":"À vérifier";
function sectionTop(){
 const sticky=$("rayonSticky");
 return document.querySelector(".top").offsetHeight+(getComputedStyle(sticky).position==="sticky"?sticky.offsetHeight:0)+6;
}
function jumpTo(node,focus=true){
 if(!node)return;
 if(focus)node.focus({preventScroll:true});
 const top=node.getBoundingClientRect().top+window.scrollY-sectionTop();
 window.scrollTo({top:Math.max(0,top),behavior:"instant"});
}
// Plan de dessus et vue de face. Les petites cases servent uniquement à
// retrouver le grand panier correspondant. Aucune écriture depuis cet aperçu.
function mountLocator(){
 const map=$("rayonCompass");
 for(const z of R().zones){
  const pair=E("div","compass-face");
  pair.dataset.side=z.id;
  const go=button("",()=>jumpZone(z.id));
  go.dataset.jump=z.id;
  const direction=z.id==="saison"?"Vitrine":z.id==="libre"?"Magasin":"";
  go.append(E("strong","",z.icon));
  if(direction)go.append(E("span","",direction));
  go.setAttribute("aria-label","Aller à la face "+z.icon+(direction?" · "+direction:""));
  go.setAttribute("aria-controls","rayonBoard");
  pair.append(go);map.append(pair);
 }
 const cold=button("",()=>jumpZone("fridge"));
 cold.dataset.jump="fridge";cold.setAttribute("aria-controls","rayonBoard");
 cold.append(symbol("snow"),E("span","","Frigo"));map.append(cold);
 $("rayonLoose").onclick=()=>jumpZone("unplaced");
 $("rayonSceneRows").addEventListener("click",event=>{
  const line=event.target.closest("[data-scene-level]");
  if(!line)return;
  const zone=$("rayonScene").dataset.zone;
  const section=currentGrid()?.querySelector('[data-overview-zone="'+zone+'"]');
  const row=section?.querySelector('[data-shelf-level="'+line.dataset.sceneLevel+'"]');
  if(!row)return;
  closeFilters();
  const slot=event.target.closest("[data-slot]")?.dataset.slot;
  const tile=slot&&row.querySelector('[data-cell="'+slot+'"]');
  if(tile){
   currentGrid().querySelectorAll(".targeted").forEach(el=>el.classList.remove("targeted"));
   highlight=tile.dataset.facing||null;
   tile.classList.add("targeted");
   scrollToTile(tile);
  }else jumpTo(row);
  lastJump={section,row,y:scrollY};
  refreshShortcuts();
 });
}
function prepareLocator(products,unplaced){
 const map=$("rayonCompass"),cold=map.querySelector('[data-jump="fridge"]');
 const side=R().fridgeFace(products);
 const parent=map.querySelector('[data-side="'+side+'"]');
 if(cold.parentElement!==parent)parent.prepend(cold);
 cold.setAttribute("aria-label","Aller au frigo · "+zoneName(side));
 cold.title="Frigo sur la "+zoneName(side).toLowerCase();
 const loose=$("rayonLoose");
 loose.hidden=!unplaced.length||!!placing;
 loose.textContent="À placer · "+unplaced.length;
 loose.setAttribute("aria-label","Voir les produits à placer · "+unplaced.length);
 $("rayonScene").removeAttribute("data-zone");
}
function sceneLine(zone,row,i){
 const level=i+1;
 const b=button("",null,"scene-line");
 b.dataset.sceneLevel=level;
 b.setAttribute("aria-controls","rayonBoard");
 b.setAttribute("aria-label","Aller à l’étagère "+level+" · "+zoneName(zone)+" · "+window.FreshUI.count(row.capacity,"case"));
 const line=E("span","scene-stock");
 line.setAttribute("aria-hidden","true");line.style.setProperty("--capacity",row.capacity);
 const valid=placing?new Set(R().freeStarts(row,placing.span,placing.duplicate?null:placing.id)):null;
 for(let n=1;n<=row.capacity;n++){
  const id=row.slots.get(n);
  if(!id&&row.occupied.has(n))continue;
  const p=id&&find(id),span=row.widths.get(id)||1;
  const slot=E("span","scene-slot");
  slot.dataset.slot=String(n);
  slot.style.gridColumn=n+" / span "+span;
  if(p){
   slot.classList.add(p.status==="paused"?"held":fillClass(p.shelfFill));
   if(!onlyActive||p.status==="active"||placing)slot.append(productArt(p));
   slot.title=p.name+" · "+positionText(plan.locations.get(id));
   if(id===placing?.id)slot.classList.add("scene-origin");
  }else{
   slot.classList.add(valid?.has(n)?"possible":"vacant");
   slot.title="Case "+n+" · Libre";
  }
  line.append(slot);
 }
 b.append(E("span","scene-number",String(level)),line);
 return b;
}
function drawScene(section,row){
 if(!section)return;
 const zone=section.dataset.overviewZone,scene=$("rayonScene"),host=$("rayonSceneRows");
 if(scene.dataset.zone!==zone){
  scene.dataset.zone=zone;
  host.replaceChildren();
  const rows=plan.shelves.get(zone)||[];
  $("rayonSceneName").textContent=zone==="unplaced"?"Hors rayon":zoneName(zone);
  host.classList.toggle("many-levels",rows.length>4);
  if(rows.length){
   rows.forEach((shelf,i)=>host.append(sceneLine(zone,shelf,i)));
  }else{
   const group=E("span","scene-loose");
   group.setAttribute("aria-hidden","true");
   for(const tile of [...section.querySelectorAll("[data-facing]")].slice(0,12)){
    group.append(productArt(find(tile.dataset.facing)));
   }
   host.append(group);
  }
 }
 const active=row?.dataset.shelfLevel;
 const marked=section.querySelector(".targeted");
 const markedLevel=marked?.closest(".whole-shelf")?.dataset.shelfLevel;
 for(const b of host.querySelectorAll("[data-scene-level]")){
  if(b.dataset.sceneLevel!==active){b.removeAttribute("aria-current");continue}
  if(!b.hasAttribute("aria-current")&&host.classList.contains("many-levels")){
   const area=host.getBoundingClientRect(),line=b.getBoundingClientRect();
   if(line.bottom>area.bottom)host.scrollTop+=line.bottom-area.bottom;
   else if(line.top<area.top)host.scrollTop-=area.top-line.top;
  }
  b.setAttribute("aria-current","location");
 }
 const old=host.querySelector(".scene-target");
 const next=markedLevel&&marked?.dataset.cell?host.querySelector('[data-scene-level="'+markedLevel+'"] [data-slot="'+marked.dataset.cell+'"]'):null;
 if(next!==old){
  old?.classList.remove("scene-target");next?.classList.add("scene-target");
 }
}
function scrollToTile(tile){
 const row=tile.closest(".whole-shelf")||tile;
 const near=tile.getBoundingClientRect().bottom-row.getBoundingClientRect().top<innerHeight-sectionTop()-110;
 jumpTo(near?row:tile,false);
 (tile.disabled||!tile.matches("button")?row:tile).focus({preventScroll:true});
 lastJump={section:tile.closest(".whole-face"),row,y:scrollY};
 refreshShortcuts();
}

let jumpFrame=0,lastJump=null;
function refreshShortcuts(){
 if(jumpFrame||!open||$("rayonShortcuts").hidden)return;
 jumpFrame=requestAnimationFrame(()=>{
  jumpFrame=0;
  if(!open||!currentGrid()||$("rayonShortcuts").hidden)return;
  const edge=sectionTop()+12;
  const heads=[...currentGrid().children];
  const end=scrollY+innerHeight>=document.documentElement.scrollHeight-3;
  if(lastJump&&(lastJump.y!==scrollY||!lastJump.section.isConnected))lastJump=null;
  const physical=heads.filter(s=>s.dataset.overviewZone!=="unplaced");
  const current=lastJump?.section||(end?physical.at(-1):heads.filter(n=>n.getBoundingClientRect().top<=edge).at(-1)||heads[0]);
  const rows=[...current.querySelectorAll(".whole-shelf")];
  const level=lastJump?.row||rows.filter(n=>n.getBoundingClientRect().top<=edge+45).at(-1)||rows[0];
  drawScene(current,level);
  for(const b of $("rayonShortcuts").querySelectorAll("[data-jump]")){
   if(b.dataset.jump===current?.dataset.overviewZone)b.setAttribute("aria-current","location");
   else b.removeAttribute("aria-current");
  }
 });
}
function jumpZone(zone){
 closeFilters();
 const section=$("rayonBoard").querySelector('[data-overview-zone="'+zone+'"]');
 if(!section)return;
 if(zone==="legumes"){
  section.focus({preventScroll:true});window.scrollTo({top:0,behavior:"instant"});
 }else jumpTo(section);
 lastJump={section,y:scrollY};
 refreshShortcuts();
}
function highlightGrid(id,scroll=true){
 const grid=currentGrid();
 if(!grid)return;
 const tile=[...grid.querySelectorAll("[data-facing]")].find(el=>el.dataset.facing===id);
 if(!tile)return;
 highlight=id;
 grid.querySelectorAll(".targeted").forEach(el=>el.classList.remove("targeted"));
 tile.classList.add("targeted");
 if(scroll)scrollToTile(tile);
 else refreshShortcuts();
}
function overviewProduct(p,loc,unplaced=false){
 const paused=p.status==="paused",number=ordinal(p);
 const tile=button("",()=>details(p.id),"whole-tile "+(paused?"on-hold":unplaced?"rf-unknown":fillClass(p.shelfFill)));
 const tag=E("span","whole-meta");
 const at=positionText(loc);
 tile.dataset.facing=p.id;
 const slot=loc.span>1?loc.slot+"–"+(loc.slot+loc.span-1):String(loc.slot);
 if(!unplaced){
  tag.append(E("span","whole-number",slot));
  if(slot.length>3)tag.classList.add("wide-number");
 }
 const fruit=productArt(p);
 if(!unplaced&&!paused&&!fruit.querySelector(".generic")){
  // Les fruits superposés indiquent le remplissage approximatif du panier.
  const pile=p.shelfFill===100?5:p.shelfFill===75?3:1;
  for(let i=1;i<pile;i++)fruit.append(fruit.firstElementChild.cloneNode(true));
 }
 tag.append(fruit);
 if(number){
  tag.append(E("span","whole-double",number+"/2"));
  tile.dataset.occurrence=String(number);
 }else if(loc.suggested&&!unplaced)tag.append(E("span","whole-auto","*"));
 const reserve=known(p)?p.stock+" "+p.unit+" en réserve":"Réserve à compter";
 const label=paused?"En pause":R().fillLabel(p.shelfFill);
 tile.title=[p.name,at,number?"Emplacement "+number+" sur 2":"",label,reserve,
  loc.suggested&&!unplaced?"Emplacement proposé":""].filter(Boolean).join(" · ");
 tile.setAttribute("aria-label",tile.title);
 tile.append(tag,E("strong","whole-name",p.name),E("span","whole-status",paused?"En pause":unplaced?"À placer":summaryFill(p.shelfFill)));
 if(placing){
  tile.disabled=true;
  if(p.id===placing.id)tile.classList.add("origin");
 }else if(highlight===p.id)tile.classList.add("targeted");
 return tile;
}
function overviewVacancy(zone,level,slot,fits){
 const label=zoneName(zone)+" · Étagère "+level+" · Case "+slot;
 const b=button("",()=>placing?finishPlacement(zone,level,slot):openSlot(zone,level,slot),"whole-tile whole-free");
 b.disabled=!!placing&&!fits;
 if(fits)b.classList.add("eligible");
 const range=fits&&placing.span>1?slot+"–"+(slot+placing.span-1):String(slot);
 const verb=fits?"Placer ici":placing?"Trop étroit":"Libre";
 b.setAttribute("aria-label",verb+" · "+label);
 b.append(E("span","whole-number",range),symbol(fits?"target":"plus"),E("strong","",verb));
 return b;
}
function overviewShelf(zone,row,level){
 const shelf=E("section","whole-shelf"),head=E("div","whole-level");
 shelf.dataset.shelfLevel=String(level);shelf.tabIndex=-1;
 const free=row.capacity-row.occupied.size;
 const eligible=placing?new Set(R().freeStarts(row,placing.span,placing.duplicate?null:placing.id)):null;
 const info=placing?window.FreshUI.count(eligible.size,"place")+" possible"+(eligible.size>1?"s":"")
  :window.FreshUI.count(row.capacity,"case")+(free?" · "+free+" libre"+(free>1?"s":""):"");
 head.append(E("h3","","Étagère "+level),E("small","",info));
 const grid=E("div","whole-cells");
 for(let n=1;n<=row.capacity;n++){
  const id=row.slots.get(n);
  if(!id&&row.occupied.has(n))continue;
  const p=id&&find(id);
  if(p&&onlyActive&&p.status!=="active"&&!placing){
   const held=E("span","whole-tile reserved");
   held.append(E("span","whole-number",String(n)),E("span","","En pause"));
   held.dataset.cell=String(n);
   held.style.setProperty("--span",row.widths.get(id)||1);
   grid.append(held);continue;
  }
  const cell=p?overviewProduct(p,plan.locations.get(id)):overviewVacancy(zone,level,n,eligible?.has(n));
  cell.dataset.cell=String(n);
  if(p&&row.widths.get(id)>1)cell.style.setProperty("--span",row.widths.get(id));
  grid.append(cell);
 }
 grid.style.setProperty("--baskets",row.capacity);
 shelf.append(head,grid);
 return shelf;
}
function drawWhole(board,products){
 const wrapper=E("div","whole-rayon");
 const unplaced=products.filter(p=>plan.locations.get(p.id).zone==="unplaced"&&(!onlyActive||p.status==="active")).sort(ranked);
 const showUnplaced=!!unplaced.length&&!placing;
 prepareLocator(products,unplaced);
 if(placing){
  $("rayonPlacementName").textContent=(placing.duplicate?"2ᵉ position · ":"Placer · ")+find(placing.id).name;
  $("rayonPlacementHelp").textContent="Touche une case verte · "+window.FreshUI.count(placing.span,"case");
 }
 for(const z of zones()){
  const section=E("section","whole-face");
  section.dataset.overviewZone=z.id;section.tabIndex=-1;
  section.setAttribute("aria-label",zoneName(z.id));
  const rows=plan.shelves.get(z.id);
  const items=plan.items.filter(p=>plan.locations.get(p.id).zone===z.id&&(!onlyActive||p.status==="active"));
  const head=E("div","whole-head");
  const heading=E("h2","",zoneName(z.id));
  if(z.id==="fridge")heading.prepend(symbol("snow"));
  head.append(heading,E("span","whole-count",countRefs(items)+" réf."));
  const low=countRefs(items.filter(p=>p.status==="active"&&R().need(p)));
  if(low&&!placing)head.append(E("span","whole-low",low+" à remplir"));
  if(!placing){
   const expand=button("Détail",()=>{
    returnTo=currentView();chooseFace(z.id,true);
   },"whole-detail");
   expand.setAttribute("aria-label","Détail · "+zoneName(z.id));
   expand.append(symbol("next"));head.append(expand);
  }
  section.append(head);
  rows.forEach((row,i)=>section.append(overviewShelf(z.id,row,i+1)));
  const footer=E("div","whole-footer");
  if(items.some(p=>plan.locations.get(p.id).suggested))footer.append(E("small","","* Placement proposé"));
  if(!placing&&z.id==="fridge"){
   const dlc=button("Dates courtes",()=>{returnTo=currentView();chooseFace("fridge",true);jumpDlc()});
   dlc.prepend(symbol("snow"));footer.append(dlc);
  }
  if(!placing&&(!state.server||state.admin)&&products.length&&rows.length<R().MAX_LEVELS){
   const add=button("Ajouter une étagère",()=>changeShelf(z.id,"add",rows.length));
   add.prepend(symbol("plus"));add.disabled=state.saving||state.conflict;
   add.setAttribute("aria-label","Ajouter une étagère · "+zoneName(z.id));footer.append(add);
  }
  if(footer.childElementCount)section.append(footer);
  wrapper.append(section);
 }
 if(showUnplaced){
  const section=E("section","whole-face");
  section.dataset.overviewZone="unplaced";section.tabIndex=-1;
  const head=E("div","whole-head"),grid=E("div","whole-cells");
  head.append(E("h2","","À placer"),E("span","whole-count",window.FreshUI.count(unplaced.length,"produit")));
  const list=button("Détail",()=>{setMode("unplaced");chooseFace("unplaced",true)},"whole-detail");
  list.append(symbol("next"));head.append(list);
  for(const p of unplaced)grid.append(overviewProduct(p,plan.locations.get(p.id),true));
  grid.style.setProperty("--baskets",grid.childElementCount);
  section.append(head,grid);wrapper.append(section);
 }
 board.append(wrapper);
 const start=wrapper.firstElementChild;
 drawScene(start,start.querySelector(".whole-shelf"));
 if(placing&&!wrapper.querySelector(".eligible"))$("rayonPlacementHelp").textContent="Aucune place assez large. Annule pour modifier la largeur.";
 refreshShortcuts();
}

function drawIsland(products){
 const map=$("rayonIsland"),fridge=R().fridgeFace(products);
 const all=plan.items.filter(p=>!onlyActive||p.status==="active");
 const atFace=id=>all.filter(p=>plan.locations.get(p.id).zone===id).sort((a,b)=>{
  const x=plan.locations.get(a.id),y=plan.locations.get(b.id);
  return x.level-y.level||x.slot-y.slot;
 });
 const unplaced=countRefs(atFace("unplaced"));
 $("islandUnplaced").textContent="Non placés · "+unplaced;
 const lots=products.flatMap(p=>R().dlcValue(p.shelfDlc)),urgent=lots.filter(l=>["past","today","soon"].includes(R().dateStatus(l.date))).length;
 const fridgeButton=$("islandFridge")||button("",()=>openFace("fridge"),"fridge-button");
 fridgeButton.id="islandFridge";fridgeButton.onclick=()=>openFace("fridge");
 const cold=E("span","fridge-name");
 cold.append(E("strong","","Frigo"),E("small","",window.FreshUI.count(lots.length,"lot")+" DLC"));
 fridgeButton.replaceChildren(symbol("snow"),cold,symbol("next"));
 fridgeButton.classList.toggle("urgent",urgent>0);
 map.replaceChildren();
 for(const zone of R().zones){
  const group=E("div","island-face island-"+zone.id);
  if(zone.id===fridge){group.classList.add("with-fridge");group.append(fridgeButton)}
  group.append(faceButton(zone,atFace(zone.id)));map.append(group);
 }
 const priority=products.filter(canRefill).sort(byFill);
 const waiting=products.filter(blockedRefill).sort(byFill);
 const routes=$("rayonPriorities");
 routes.replaceChildren();
 const shortcut=button("",()=>{openFace("fridge");jumpDlc()},"dlc-shortcut");
 const desc=E("span");desc.append(E("strong","","Dates courtes"),E("small","",urgent?window.FreshUI.count(urgent,"lot")+" à vérifier":lots.length?window.FreshUI.count(lots.length,"lot")+" en suivi":"Aucun lot en suivi"));
 shortcut.append(symbol("snow"),desc,symbol("next"));
 routes.append(shortcut);
 function group(key,items,limit){
  const block=E("section","refill-group "+key);
  const head=E("div","priority-head");
  head.append(E("h3","",modeNames[key]),E("strong","",String(items.length)));
  block.append(head);
  if(!items.length)block.append(E("p","rayon-sub",waiting.length?"Aucun réassort possible pour le moment.":"Aucun produit à remplir."));
  for(const p of items.slice(0,limit))block.append(resultRow(p));
  if(items.length>limit){
   const more=button("Voir les "+items.length+" produits",()=>{setMode(key);chooseFace("all",true)},"text-btn");
   more.setAttribute("aria-label",modeNames[key]+" · "+more.textContent);
   block.append(more);
  }
  routes.append(block);
 }
 group("refill",priority,waiting.length?3:4);
 if(waiting.length)group("blocked",waiting,priority.length?2:4);
}
function render(){
 if(!open)return;
 const products=state.products||[];
 plan=R().shelfMap(products);facingIndex=plan.index;
 if(placing&&(!find(placing.id)||state.conflict||state.server&&!state.admin||placing.signature!==placementSignature(placing.id))){
  placing=null;$("rayonLive").textContent="Le plan a changé. Sélectionne à nouveau le produit.";
 }
 const panel=$("fleRayonPanel"),active=products.filter(p=>p.status==="active");
 const activeSet=onlyActive?active:products;
 $("rayonShowLow").querySelector("b").textContent=active.filter(R().need).length;
 $("rayonFilter").querySelector('[value="unknown"]').textContent="À vérifier ("+activeSet.filter(p=>p.shelfFill==null).length+")";
 $("rayonCount").textContent=active.length;
 $("rayonEmpty").textContent=active.filter(p=>p.shelfFill===0&&known(p)&&p.stock===0).length;
 const q=query(),home=!focusFace&&zoneFilter==="all"&&mode==="all"&&!q;
 const isPlan=home&&mapMode,isWhole=home&&!mapMode;
 $("rayonShowAll").setAttribute("aria-pressed",String(isWhole));
 $("rayonShowPlan").setAttribute("aria-pressed",String(isPlan));
 $("rayonShowLow").setAttribute("aria-pressed",String(mode==="low"));
 $("rayonShortcuts").hidden=!isWhole;
 $("rayonPlacementGuide").hidden=!placing;
 const proposed=products.filter(p=>!p.shelfPlacement).length;
 $("rayonNotice").textContent=state.conflict?"Conflit de sauvegarde":state.saving||state.dirty?"Sauvegarde en cours…":proposed?window.FreshUI.count(proposed,"placement")+" à confirmer":"Disposition enregistrée";
 $("rayonAdopt").disabled=!proposed||state.saving||state.conflict;
 $("rayonAdopt").hidden=!proposed;$("rayonManage").hidden=!(state.server&&!state.admin);
 $("fridgeFaceSelect").value=R().fridgeFace(products);
 $("fridgeFaceNote").textContent=products.some(p=>R().faceValue(p.rayonFridgeFace))?"Position enregistrée":"Position proposée";
 panel.classList.toggle("face-focused",focusFace);panel.classList.toggle("placing",!!placing);
 const fromResults=isWhole&&!!returnTo&&!placing;
 panel.classList.toggle("from-results",fromResults);
 if(fromResults){
  $("rayonFocusBack").title="Retour aux résultats";
  $("rayonFocusBack").setAttribute("aria-label","Retour aux résultats");
 }
 $("fleRayonSearch").placeholder=focusFace?"Sur cette face":"Chercher";
 $("rayonFocus").hidden=!focusFace;$("rayonOverview").hidden=!isPlan;
 $("rayonFilterToggle").classList.toggle("filtered",mode!=="all"||onlyActive);
 $("rayonFilterToggle").setAttribute("aria-label","Filtres du rayon"+(mode!=="all"||onlyActive?" actifs":""));
 const board=$("rayonBoard");
 resizeRails?.disconnect();
 for(const sc of board.querySelectorAll("[data-shelf-scroll]")){
  if(!sc.hasAttribute("data-placing"))shelfScroll.set(sc.dataset.shelfScroll,sc.scrollLeft);
  else if(placing)placing.scroll.set(sc.dataset.shelfScroll,sc.scrollLeft);
 }
 board.replaceChildren();
 if(isWhole){drawWhole(board,products);return}
 if(isPlan){drawIsland(products);return}
 if(!focusFace){drawResults(board,products,q);return}
 renderFace(board,products,zoneFilter,q);
 if(zoneFilter==="fridge"&&!placing)board.append(dlcPanel(products,q));
 for(const sc of board.querySelectorAll("[data-shelf-scroll]")){
  const key=sc.dataset.shelfScroll,first=placing&&sc.querySelector(".eligible");
  if(placing){
   sc.dataset.placing="";
   if(placing.scroll.has(key))sc.scrollLeft=placing.scroll.get(key);
   else if(first)centerTile(first);
  }else sc.scrollLeft=shelfScroll.get(key)||0;
  sc.dispatchEvent(new Event("resize-shelf"));
  resizeRails?.observe(sc);resizeRails?.observe(sc.firstElementChild);
 }
}

function trySlot(id,zone,level,slot,span,duplicate=false){
 const action={id,zone,level,slot,span,duplicate};
 if(!R().slotChange(state.products,action)){
  alert(duplicate?"Choisis des cases libres pour le deuxième emplacement.":"Pas assez de cases libres. Seuls les paniers de même largeur peuvent être échangés.");
  return false;
 }
 const plan=R().shelfSlots(state.products,zone,level),other=plan.occupied.get(slot);
 if(other&&other!==id&&!confirm("Échanger les deux paniers de même largeur ?"))return false;
 fire("fle:rayon-slot",action);
 return true;
}
function openSlot(zone,level,slot){
 if(!need())return;
 const host=$("rayonDetails");host.replaceChildren();
 $("rayonDialogTitle").textContent="Case "+slot+" · Étagère "+level;
 let duplicate=false;
 const modes=E("div","rayon-detail-nav slot-mode"),hint=E("p","rayon-sub");
 modes.setAttribute("role","group");modes.setAttribute("aria-label","Emplacement du produit");
 const move=button("Déplacer ici",()=>switchMode(false));
 const copy=button("Placer aussi ici",()=>switchMode(true));
 copy.id="rayonCopyHere";
 modes.append(move,copy);
 const search=E("input");search.type="search";search.placeholder="Rechercher un produit…";
 const list=E("div","rayon-slot-picker");
 const width=select([["keep","Largeur actuelle"],...Array.from({length:12},(_,i)=>[i+1,(i+1)+" case"+(i?"s":"")])],"keep");
 function draw(){
  list.replaceChildren();
  const q=R().searchText(search.value),locations=plan.locations;
  const items=[...facingIndex.values()].filter(p=>R().searchText(p.name).includes(q)).sort((a,b)=>a.name.localeCompare(b.name,"fr"));
  for(const p of items){
   const loc=locations.get(p.id);
   if(!loc||duplicate&&(ordinal(p)||loc.zone==="unplaced"))continue;
   const b=button("",()=>{
    if(!need())return;
    if(trySlot(p.id,zone,level,slot,width.value==="keep"?undefined:Number(width.value),duplicate))dialog.close();
   },"slot-pick");
   b.append(productArt(p));
   const label=E("span");
   label.append(E("strong","",p.name+(ordinal(p)?" · "+ordinal(p)+"/2":"")),E("small","",positionText(loc)));
   b.append(label);list.append(b);
  }
  if(!list.children.length)list.append(E("p","rayon-sub",duplicate?"Aucun produit correspondant avec un seul emplacement.":"Aucun produit trouvé."));
 }
 function switchMode(next){
  duplicate=next;
  move.setAttribute("aria-pressed",String(!next));copy.setAttribute("aria-pressed",String(next));
  hint.textContent=next?"Garde la première case et ajoute une deuxième position. La réserve et la commande restent communes.":"La case actuelle sera libérée. Tu peux aussi choisir un produit non placé.";
  width.options[0].disabled=next;width.value=next?"1":"keep";
  draw();
 }
 search.oninput=draw;
 host.append(modes,hint,makeLabel("Largeur du panier",width),makeLabel("Produit",search),list);
 switchMode(false);
 if(!dialog.open)dialog.showModal();
}
// Placement is a two-tap operation. Only the last tap can write to the
// existing, guarded slot-change flow. Leaving the tab cancels the gesture.
function placementSignature(id){
 const p=find(id);
 return p?JSON.stringify([referenceId(p),p.name,p.status,p.secondPlacement,plan.locations.get(id)]):"";
}
function beginPlacement(id,duplicate,width){
 if(!need())return;
 const p=find(id),from=plan.locations.get(id);
 const onGrid=!!currentGrid();
 if(!p||!from||duplicate&&(ordinal(p)||from.zone==="unplaced"))return;
 if(dialog.open)dialog.close();
 placing={id,duplicate,span:R().widthValue(width),scroll:new Map(),before:currentView(),signature:placementSignature(id)};
 $("fleRayonSearch").value="";setMode("all");
 const zone=from.zone==="unplaced"?(p.category==="Fruit"?"fruits":"legumes"):from.zone;
 if(onGrid){
  closeFilters();render();
  const local=currentGrid().querySelector('[data-overview-zone="'+zone+'"]');
  const first=local?.querySelector(".eligible")||currentGrid().querySelector(".eligible");
  if(first)jumpTo(first.closest(".whole-shelf"),false);
  else jumpZone(zone);
 }else chooseFace(zone,true);
}
function cancelPlacement(){
 if(!placing)return;
 const before=placing.before;
 placing=null;restoreView(before);
}
function finishPlacement(zone,level,slot){
 if(!placing||!need())return;
 const pending=placing,{id,span,duplicate}=pending;
 const target=plan.shelves.get(zone)?.[level-1];
 if(placementSignature(id)!==pending.signature||!R().freeStarts(target,span,duplicate?null:id).includes(slot)){
  $("rayonLive").textContent="Cette case a changé. Vérifie le nouvel emplacement.";return;
 }
 const source=referenceId(find(id));
 placing=null;
 if(!trySlot(id,zone,level,slot,span,duplicate)){placing=pending;render();return}
 const actual=plan.byProduct.get(source)?.find(key=>{
  const loc=plan.locations.get(key);return loc.zone===zone&&loc.level===level&&loc.slot===slot;
 });
 if(actual){
  if(["all","unplaced"].includes(pending.before.zone)&&(pending.before.mode!=="all"||pending.before.q)){
   returnTo=pending.before;
   $("rayonFocusBack").title="Retour aux résultats";
   $("rayonFocusBack").setAttribute("aria-label",$("rayonFocusBack").title);
  }
  reveal(actual);$("rayonLive").textContent=find(actual).name+" · "+positionText(plan.locations.get(actual));
 }else render();
}
function jumpDlc(){
 document.querySelector(".dlc-module")?.scrollIntoView({block:"start",behavior:"instant"});
}
function showHit(step){
 if(!queryHits.length)return;
 hitIndex=(hitIndex+step+queryHits.length)%queryHits.length;
 $("rayonHits").textContent=(hitIndex+1)+" / "+queryHits.length;
 reveal(queryHits[hitIndex]);
}
function updateHits(){
 const show=!placing&&(!!query()||mode!=="all");
 $("rayonHitNav").hidden=!show;
 $("rayonHitNext").disabled=$("rayonHitPrev").disabled=!queryHits.length;
 const index=queryHits.indexOf(highlight);
 hitIndex=index;
 $("rayonHits").textContent=!queryHits.length?"Aucun résultat":index<0?window.FreshUI.count(queryHits.length,"case"):(index+1)+" / "+queryHits.length;
}
// The coloured overview doubles as a scrubber for long shelves.
// It always navigates. A product can only be placed on a full-size tile.
function shelfNavigation(track,row,label,eligible){
 const bar=E("div","shelf-nav");
 const back=iconButton("prev","Cases précédentes · "+label,()=>step(-1));
 const forward=iconButton("next","Cases suivantes · "+label,()=>step(1));
 const ruler=E("div","shelf-ruler");
 const mini=makeStrip(row);
 if(eligible){
  for(const n of eligible){
   const cell=E("i","free-mark");cell.style.gridColumn=String(n);mini.append(cell);
  }
 }
 const range=E("input");
 range.type="range";range.min="0";range.value="0";
 range.setAttribute("aria-label","Faire défiler les cases · "+label);
 function step(direction){
  const stepSize=track.querySelector(".elevation-slot").offsetWidth;
  const amount=stepSize>track.clientWidth?track.clientWidth*.8:Math.max(stepSize,track.clientWidth*.78);
  track.scrollBy({left:direction*amount,behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
 }
 function sync(){
  const max=track.scrollWidth-track.clientWidth;
  bar.hidden=max<=1;
  if(bar.hidden)return;
  range.max=String(max);range.value=String(Math.round(track.scrollLeft));
  const fraction=track.clientWidth/track.scrollWidth;
  range.style.setProperty("--visible",Math.max(4,100*fraction)+"%");
  const start=track.scrollLeft/track.scrollWidth;
  range.setAttribute("aria-valuetext","Cases "+(Math.floor(start*row.capacity)+1)+" à "+Math.min(row.capacity,Math.ceil((start+fraction)*row.capacity))+" sur "+row.capacity);
  back.disabled=track.scrollLeft<=1;
  forward.disabled=track.scrollLeft>=max-1;
 }
 range.oninput=()=>{track.scrollLeft=Number(range.value)};
 ruler.append(mini,range);bar.append(back,ruler,forward);
 track.addEventListener("scroll",sync,{passive:true});
 track.addEventListener("resize-shelf",sync);
 return bar;
}
const resizeRails=typeof ResizeObserver==="undefined"?null:new ResizeObserver(entries=>{
 for(const {target} of entries)target.closest(".elevation-scroll")?.dispatchEvent(new Event("resize-shelf"));
});
function centerTile(tile){
 const track=tile.closest(".elevation-scroll");
 const rect=tile.getBoundingClientRect(),frame=track.getBoundingClientRect();
 track.scrollLeft+=rect.left-frame.left-Math.max(0,(frame.width-rect.width)/2);
}
function cellFrame(zone,level,n,width){
 const frame=E("div","elevation-slot");
 frame.style.setProperty("--slot-span",String(width));frame.dataset.cell=n;
 const k=String(n).padStart(2,"0");
 frame.append(E("span","slot-number",width>1?k+"–"+String(n+width-1).padStart(2,"0"):k));
 frame.addEventListener("dragover",e=>{if(drag&&allowed()&&!placing){e.preventDefault();frame.classList.add("rayon-drop")}});
 frame.addEventListener("dragleave",()=>frame.classList.remove("rayon-drop"));
 frame.addEventListener("drop",e=>{
  e.preventDefault();frame.classList.remove("rayon-drop");
  if(!drag||placing||!need())return;
  const moved=drag;drag=null;trySlot(moved,zone,level,n);
 });
 return frame;
}
function makeShelf(zone,level,label,last,visible){
 const row=plan.shelves.get(zone)[level-1];
 const shelf=E("section","elevation-shelf"),head=E("div","elevation-head"),info=E("div","level-name");
 const free=row.capacity-row.occupied.size;
 const eligible=placing?new Set(R().freeStarts(row,placing.span,placing.duplicate?null:placing.id)):null;
 shelf.dataset.shelfLevel=String(level);shelf.tabIndex=-1;shelf.setAttribute("aria-label",label);
 info.append(E("strong","",label),E("small","",placing?window.FreshUI.count(eligible.size,"place")+" possible"+(eligible.size>1?"s":""):window.FreshUI.count(row.capacity,"case")+" · "+free+" libre"+(free>1?"s":"")));
 const controls=E("div","elevation-controls");
 for(const [delta,icon,text] of [[-1,"minus","Retirer la dernière case libre"],[1,"plus","Ajouter une case"]]){
  const control=iconButton(icon,text+" · "+label,()=>{
   if(!need())return;
   fire("fle:rayon-capacity",{zone,level,capacity:row.capacity+delta});
   if(delta===1){
    const sc=$("rayonBoard").querySelector('[data-shelf-level="'+level+'"] .elevation-scroll');
    if(sc)sc.scrollLeft=sc.scrollWidth;
   }
  });
  control.disabled=state.saving||state.conflict||(delta===1?row.capacity>=3000:row.capacity<=Math.max(1,row.max));
  controls.append(control);
 }
 if(!placing)head.append(info,controls);else head.append(info);
 shelf.append(head);
 const track=E("div","elevation-scroll");track.dataset.shelfScroll=zone+":"+level;
 track.tabIndex=0;track.setAttribute("role","region");track.setAttribute("aria-label",label+" · Défilement horizontal");
 const slots=E("div","elevation-slots");
 for(let n=1;n<=row.capacity;n++){
  const id=row.slots.get(n),p=id?find(id):null;
  if(!id&&row.occupied.has(n))continue;
  const width=id?row.widths.get(id):1,frame=cellFrame(zone,level,n,width);
  if(p){
   const b=card(p,plan.locations.get(id));
   if(!visible.has(id))b.classList.add("slot-muted");
   if(placing){
    b.disabled=true;
    if(id===placing.id)frame.classList.add("origin");
   }
   if(id===highlight)b.classList.add("targeted");
   frame.append(b);
  }else{
   const valid=!!eligible?.has(n);
   const b=button("",()=>placing?finishPlacement(zone,level,n):openSlot(zone,level,n),"slot-empty");
   b.disabled=!!placing&&!valid;
   b.setAttribute("aria-label",(valid?"Placer ici":"Case libre")+" · "+zoneName(zone)+" · Étagère "+level+" · Case "+n);
   b.append(symbol(valid?"target":"plus"),E("strong","",valid?"Ici":b.disabled?"Trop étroit":"Libre"));
   if(valid){b.classList.add("eligible");b.append(E("small","",placing.span>1?"Cases "+n+"–"+(n+placing.span-1):"Case "+n))}
   frame.append(b);
  }
  slots.append(frame);
 }
 track.append(slots);shelf.append(track,shelfNavigation(track,row,label,eligible),E("div","elevation-wood"));
 if(level===last&&last>R().BASE_LEVELS&&!row.occupied.size&&(!state.server||state.admin)&&!placing){
  const remove=button("Retirer cette étagère vide",()=>changeShelf(zone,"remove",last),"rayon-remove-shelf");
  remove.disabled=state.saving||state.conflict;shelf.append(remove);
 }
 return shelf;
}
function renderFace(board,products,zone,q){
 const z=zones().find(x=>x.id===zone);if(!z)return;
 const refs=plan.items.filter(p=>plan.locations.get(p.id).zone===zone&&(!onlyActive||p.status==="active"));
 const rows=plan.shelves.get(zone),last=rows.length,add=$("rayonAddShelf");
 const visible=new Set(refs.filter(p=>matches(p,plan.locations.get(p.id),q)).map(p=>p.id));
 queryHits=rows.flatMap(row=>[...row.slots].sort((a,b)=>a[0]-b[0]).map(([,id])=>id).filter(id=>visible.has(id)));
 updateHits();
 $("rayonFocusTitle").textContent=zone==="fridge"?"Frigo":z.short;
 $("rayonSideName").textContent=({saison:"Vitrine",libre:"Magasin",legumes:"Grand côté",fruits:"Grand côté",fridge:"Produits frais"})[zone];
 $("rayonFocusInfo").textContent=last+" étagères · "+countRefs(refs)+" réf. · "+countRefs(refs.filter(p=>p.status==="active"&&R().need(p)))+" à remplir";
 $("rayonFocusBack").title=returnTo&&(returnTo.q||returnTo.mode!=="all")?"Retour aux résultats":mapMode?"Retour au plan":"Retour à toutes les étagères";
 $("rayonFocusBack").setAttribute("aria-label",$("rayonFocusBack").title);
 const hitFaces=new Set(q?plan.items.filter(p=>matches(p,plan.locations.get(p.id),q)).map(p=>plan.locations.get(p.id).zone):[]);
 for(const b of document.querySelectorAll("[data-pick-face]")){
  const key=b.dataset.pickFace,matched=hitFaces.has(key);
  b.classList.toggle("has-hits",matched);
  b.setAttribute("aria-label",zoneName(key)+(matched?" · Résultats disponibles":""));
  b.setAttribute("aria-pressed",String(key===zone));
 }
 add.disabled=last>=R().MAX_LEVELS||!products.length||state.saving||state.conflict;
 add.textContent=last>=R().MAX_LEVELS?"Maximum atteint":!products.length?"Catalogue vide":"Ajouter une étagère";
 add.prepend(symbol("plus"));add.onclick=()=>changeShelf(zone,"add",last);
 $("rayonGoDlc").hidden=zone!=="fridge"||!!placing;
 if(placing){
  const p=find(placing.id);
  $("rayonPlacementName").textContent=(placing.duplicate?"2ᵉ position · ":"Placer · ")+p.name;
  $("rayonPlacementHelp").textContent=rows.some(row=>R().freeStarts(row,placing.span,placing.duplicate?null:p.id).length)
   ?"Touche une case verte · "+window.FreshUI.count(placing.span,"case")
   :"Pas de place ici. Choisis une autre face.";
 }
 const module=E("section","rayon-elevation"+(zone==="fridge"?" fridge-elevation":""));
 for(const [level,label] of levelsFor(zone))module.append(makeShelf(zone,level,label,last,visible));
 board.append(module);
}

function dlcPanel(products,q){let section=E("section","rayon-module dlc-module"),head=E("div","rayon-module-head");head.append(symbol("snow"),E("h3","","Dates courtes · DLC"));section.append(head,E("p","rayon-sub","Suivi indépendant de la réserve. Vérifie la date sur le produit."));let entries=products.flatMap(p=>R().dlcValue(p.shelfDlc).map(l=>({p,l}))).filter(({p})=>!q||R().searchText(p.name).includes(q)).sort((a,b)=>a.l.date.localeCompare(b.l.date));for(const {p,l} of entries){let status=R().dateStatus(l.date),b=button("",()=>details(p.id,"dlc"),"dlc-row "+status);b.append(E("strong","",p.name),E("span","",l.qty+" unités · "+l.date.split("-").reverse().join("/")),E("small","",({past:"DLC dépassée — à retirer",today:"DLC aujourd’hui",soon:"DLC proche",later:"À surveiller"})[status]));section.append(b)}if(!entries.length)section.append(E("p","rayon-vacant","Aucun lot DLC renseigné."));let choices=select([["","Choisir une référence"],...products.slice().sort((a,b)=>a.name.localeCompare(b.name,"fr")).map(p=>[p.id,p.name])],"");let add=button("Ajouter / modifier un lot",()=>{if(choices.value)details(choices.value,"dlc");else alert("Choisis un produit.")},"rayon-primary");section.append(makeLabel("Produit du catalogue",choices),add);return section}
function dlcEditor(host,p){let area=E("section","rayon-edit");area.append(E("h3","","Zone DLC du frigo"),E("p","rayon-sub","Indique les unités placées en dates courtes. Le stock de réserve reste inchangé."));const lots=R().dlcValue(p.shelfDlc);lots.forEach((lot,i)=>{let r=E("div","dlc-row "+R().dateStatus(lot.date));r.append(E("strong","",lot.date.split("-").reverse().join("/")+" · "+lot.qty+" unités"),button("Retirer du suivi",()=>{if(!need()||!confirm("Retirer ce lot du suivi DLC ? Aucun stock ne sera modifié."))return;fire("fle:rayon-dlc",{id:p.id,lots:lots.filter((_,j)=>j!==i)});details(p.id,"dlc")}));area.append(r)});let date=E("input"),qty=E("input");date.type="date";qty.type="number";qty.min="1";qty.max="100000";qty.step="1";qty.value="1";area.append(makeLabel("Date limite de consommation",date),makeLabel("Nombre d’unités",qty),button("Ajouter au suivi DLC",()=>{if(!need())return;const n=Number(qty.value);if(!R().dateValue(date.value)||!Number.isSafeInteger(n)||n<1||n>100000||lots.length>=30){alert("Indique une date et une quantité valides (30 lots maximum par référence).");return}fire("fle:rayon-dlc",{id:p.id,lots:[...lots,{date:date.value,qty:n}]});details(p.id,"dlc")},"rayon-primary"));host.append(area)}
function details(id,initial){
 const p=find(id);if(!p)return;
 const refId=referenceId(p),product=state.products.find(item=>item.id===refId);
 if(!product)return;
 const start=initial||(dialog.open&&id===selected&&dialog.querySelector('[data-section][aria-pressed=true]')?.dataset.section)||"placement";
 selected=id;let loc=plan.locations.get(id);let host=$("rayonDetails");host.replaceChildren();$("rayonDialogTitle").textContent=p.name+(ordinal(p)?" · "+ordinal(p)+"/2":"");host.append(E("p","rayon-sub",p.category+" · "+(known(p)?p.stock+" "+p.unit+" en réserve":"Réserve non inventoriée")+(p.qty>0?" · "+p.qty+" "+p.unit+" en commande · "+window.FreshDeskOrders.label(state.orderDay,true):"")));
 let fills=E("div","rayon-fill-options");for(const [val,label] of [[0,"Vide"],[25,"< 50 %"],[75,"50–99 %"],[100,"Plein"]])fills.append(button(label,()=>{if(!need())return;fire("fle:shelf-set",{id:refId,value:val});details(id)},"rayon-fill-btn "+fillClass(val)+(p.shelfFill===val?" current":"")));host.append(E("h3","","Remplissage observé"),fills,button("Non renseigné",()=>{if(!need())return;fire("fle:shelf-set",{id:refId,value:""});details(id)},"rayon-link"));
 const row=E("div","rayon-detail-actions");row.append(button("Ajuster la réserve",()=>{if(!need())return;dialog.close();fire("fle:stock-edit",{id:refId})}),button("Statistiques",()=>{dialog.close();fire("fle:insights-open",{id:refId})}));host.append(row);
 const sectionNav=E("div","rayon-detail-nav");
 sectionNav.setAttribute("role","group");
 sectionNav.setAttribute("aria-label","Gérer le produit en rayon");
 host.append(sectionNav);
 const area=E("section","rayon-edit");
 const positionNote=E("p","rayon-sub");
 const visual=button("",()=>beginPlacement(id,duplicate,Number(width.value)),"direct-move");
 visual.id="rayonPlaceVisually";
 const toggleCopy=button("Ajouter un 2ᵉ emplacement",()=>setDuplicate(!duplicate),"add-position");
 toggleCopy.id="rayonAddPosition";toggleCopy.hidden=!!ordinal(p)||loc.zone==="unplaced";
 let duplicate=false;
 const zone=select([...R().zones.map(z=>[z.id,z.short]),["fridge","Frigo intégré"],["unplaced","Non placé"]],loc.zone);
 const level=select([],""),slot=select([],"");
 const width=select(Array.from({length:12},(_,i)=>[i+1,(i+1)+" case"+(i?"s":"")]),R().widthValue(loc.span));
 const save=button("Enregistrer l’emplacement",()=>{
  if(!need())return;
  if(zone.value==="unplaced"){if(!duplicate)removeCurrent();return}
  if(!slot.value)return;
  if(trySlot(id,zone.value,Number(level.value),Number(slot.value),Number(width.value),duplicate))dialog.close();
 },"rayon-primary");
 const remove=button("Libérer cet emplacement",removeCurrent,"remove-position");
 function removeCurrent(){
  if(need()&&confirm(ordinal(p)?"Libérer cette case et garder l’autre emplacement du produit ?":"Libérer cette case ? Le produit et son stock seront conservés.")){
   fire("fle:rayon-slot",{id,remove:true});dialog.close();
  }
 }
 function refreshSlots(){
  const unplaced=zone.value==="unplaced";
  level.disabled=slot.disabled=width.disabled=unplaced;
  save.disabled=false;slot.replaceChildren();
  if(unplaced)return;
  const z=zone.value,l=Number(level.value),w=Number(width.value);
  const plan=R().shelfSlots(state.products,z,l);
  const compatible=duplicate?null:R().compatibleSlots(state.products,id,z,l,w);
  let current=0;
  for(let n=1;n<=plan.capacity;n++){
   const owner=plan.occupied.get(n);
   const free=n+w-1<=plan.capacity&&Array.from({length:w},(_,i)=>n+i).every(i=>!plan.occupied.has(i));
   if(duplicate&&!free)continue;
   const option=new Option(n+" · "+(owner?find(owner)?.name||"Occupé":"Libre"),String(n));
   option.disabled=!duplicate&&!compatible[n-1];slot.append(option);
   if(plan.slots.get(n)===id)current=n;
  }
  const valid=[...slot.options].filter(o=>!o.disabled);
  slot.value=valid.some(o=>o.value===String(current))?String(current):valid[0]?.value||"";
  if(!valid.length){
   slot.replaceChildren(new Option("Aucune place libre",""));
   save.disabled=true;
  }
 }
 function refreshLevels(){
  const target=zone.value;
  const preferred=target===loc.zone?loc.level:Number(level.value)||1;
  const levels=levelsFor(target);
  level.replaceChildren(...levels.map(([n])=>new Option("Étagère "+n,String(n))));
  if(levels.length)level.value=String(Math.min(preferred,levels.length));
  refreshSlots();
 }
 function setDuplicate(next){
  duplicate=next;
  toggleCopy.textContent=next?"Annuler le deuxième emplacement":"Ajouter un 2ᵉ emplacement";
  toggleCopy.setAttribute("aria-pressed",String(next));
  zone.querySelector('[value="unplaced"]').disabled=next;
  remove.hidden=next||loc.zone==="unplaced";
  save.textContent=next?"Ajouter le 2ᵉ emplacement":"Enregistrer l’emplacement";
  zone.value=loc.zone;width.value=next?"1":String(R().widthValue(loc.span));
  const otherId=plan.byProduct.get(refId)?.find(key=>key!==id);
  const other=otherId&&plan.locations.get(otherId);
  visual.replaceChildren(symbol(next?"copy":"move"),document.createTextNode(next?"Placer aussi sur le plan":loc.zone==="unplaced"?"Placer sur le plan":"Déplacer sur le plan"));
  if(other){
   const jump=locationButton(otherId);
   const go=jump.onclick;
   jump.onclick=()=>{dialog.close();go()};
   jump.setAttribute("aria-label","Voir l’autre emplacement · "+positionText(other));
   positionNote.replaceChildren(E("span","","Autre emplacement · Stock et remplissage communs"),jump);
   refreshLevels();return;
  }
  positionNote.textContent=next?"La première case est conservée. Choisis une autre case libre.":loc.suggested?"Proposé · "+positionText(loc):positionText(loc);
  refreshLevels();
 }
 zone.onchange=refreshLevels;level.onchange=width.onchange=refreshSlots;
 area.append(positionNote,toggleCopy,visual,E("small","manual-label","Ou par numéro de case"),makeLabel("Face de l’îlot",zone),makeLabel("Étagère",level),
  makeLabel("Largeur du panier",width),makeLabel("Case de départ",slot),save,remove);
 host.append(area);setDuplicate(false);
 let refill=E("section","rayon-edit");refill.append(E("h3","","Réassort depuis la réserve"),E("p","rayon-sub","La quantité transférée sera déduite de la réserve. La commande reste inchangée."));let qty=E("input");qty.type="number";qty.min="1";qty.step="1";qty.inputMode="numeric";qty.max=known(p)?String(p.stock):"0";qty.value="1";let fill=select([[0,"Vide"],[25,"Moins de 50 %"],[75,"50 à 99 %"],[100,"Plein"]],p.shelfFill??75);let b=button("Confirmer le réassort",()=>{if(!need())return;let n=Number(qty.value),f=Number(fill.value);if(!Number.isSafeInteger(n)||n<=0||!known(p)||n>p.stock){alert("Vérifie la quantité disponible en réserve.");return}if(!confirm("Transférer "+n+" "+p.unit+" de "+p.name+" vers le rayon ?"))return;fire("fle:rayon-refill",{id:refId,qty:n,fill:f});dialog.close()},"rayon-primary");b.disabled=!known(p)||p.stock<=0||p.status==="paused";refill.append(makeLabel("Quantité transférée ("+p.unit+")",qty),makeLabel("Remplissage après réassort",fill),b);if(b.disabled)refill.append(E("small","rayon-sub","Réserve vide, non inventoriée ou référence en pause."));host.append(refill);dlcEditor(host,product);
 const sections=[["placement","Placement",area],["refill","Réassort",refill],["dlc","DLC",host.lastElementChild]];
 function showSection(key){
  sections.forEach(([id,,node])=>{node.hidden=id!==key});
  for(const item of sectionNav.children)item.setAttribute("aria-pressed",String(key===item.dataset.section));
 }
 for(const [key,label,node] of sections){
  const control=button(label,()=>showSection(key));
  node.id="rayon-details-"+key;
  control.dataset.section=key;
  control.setAttribute("aria-controls",node.id);
  sectionNav.append(control);
 }
 showSection(start);
 if(!dialog.open)dialog.showModal();
}
function mount(){if($("fleRayonPanel"))return;let tabs=document.querySelector(".tabs"),side=document.querySelector('.side [data-stock-open]'),mob=document.querySelector(".fle-mobile-nav [data-stock-open]");if(!tabs||!side||!mob)return;
 side.insertAdjacentHTML("afterend",'<button type="button" data-rayon-open>▥ &nbsp; Plan du rayon</button>');let stockTab=tabs.querySelector("[data-stock-open]");(stockTab||tabs.querySelector('[data-view="order"]')).insertAdjacentHTML("afterend",'<button type="button" data-rayon-open>▥ Rayon</button>');
 mob.insertAdjacentHTML("afterend",'<button type="button" data-rayon-open aria-label="Plan du rayon"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/></svg><span>Rayon</span></button>');
 const panel=E("section","rayon-panel");
 panel.id="fleRayonPanel";
 panel.innerHTML=`
  <header class="rayon-heading">
   <div><h1>Rayon</h1><p><strong id="rayonCount">0</strong> réf. actives · <strong id="rayonEmpty">0</strong> en rupture</p></div>
   <div class="rayon-views" role="group" aria-label="Vue du rayon">
    <button id="rayonShowAll">Tout voir</button>
    <button id="rayonShowPlan">Plan</button>
   </div>
  </header>
  <div class="search-strip" id="rayonSticky">
   <div class="rayon-search-row">
    <button id="rayonFocusBack" class="icon-btn" aria-label="Retour au plan"></button>
    <label class="search-box" data-icon="search"><input type="search" id="fleRayonSearch" placeholder="Chercher un produit" aria-label="Rechercher en rayon" autocomplete="off"></label>
    <button id="rayonShowLow">À remplir <b>0</b></button>
    <button id="rayonFilterToggle" class="filter-toggle" aria-label="Filtres du rayon" aria-expanded="false" aria-controls="rayonFilters" data-icon="filter"><span>Filtres</span></button>
   </div>
   <div id="rayonPlacementGuide" hidden>
    <div><strong id="rayonPlacementName"></strong><small id="rayonPlacementHelp"></small></div>
    <button id="cancelPlacement">Annuler</button>
   </div>
   <nav id="rayonShortcuts" aria-label="Repères du rayon" hidden>
    <div id="rayonCompass" role="group" aria-label="Îlot vu de dessus"></div>
    <div id="rayonScene" role="group" aria-labelledby="rayonSceneName">
     <div class="scene-head">
      <strong id="rayonSceneName"></strong>
      <button id="rayonLoose" data-jump="unplaced" aria-controls="rayonBoard" type="button" hidden>À placer</button>
     </div>
     <div id="rayonSceneRows"></div>
    </div>
   </nav>
   <div id="rayonFaceTabs" role="group" aria-label="Changer de face"></div>
   <div id="rayonHitNav" hidden>
    <span id="rayonHits" role="status"></span>
    <button id="rayonHitPrev" aria-label="Résultat précédent"></button>
    <button id="rayonHitNext" aria-label="Résultat suivant"></button>
    <button id="rayonClearHits" class="text-btn">Effacer</button>
   </div>
  </div>
  <div id="rayonFilters" class="filters" hidden>
   <label>Emplacement<select id="rayonZone"><option value="all">Toutes les faces</option></select></label>
   <label>Remplissage<select id="rayonFilter" aria-label="Filtrer les produits"><option value="all">Tous</option><option value="low">À remplir</option><option value="refill">Réassort possible</option><option value="blocked">Réassort bloqué</option><option value="empty">Vide</option><option value="unknown">À vérifier</option><option value="unplaced">Non placés</option></select></label>
   <label class="rayon-check"><input type="checkbox" id="rayonActive"> Actifs uniquement</label>
   <button type="button" class="text-btn" id="resetRayon">Réinitialiser</button>
  </div>
  <section class="island-overview" id="rayonOverview" aria-label="Îlot fruits et légumes vu de dessus">
   <section class="island-canvas">
    <div class="island-heading"><h2>Mon îlot</h2><button id="islandUnplaced" type="button">Non placés</button></div>
    <div class="floor">
     <div class="island-orientation">Vitrine · Entrée</div>
     <div class="island-map" id="rayonIsland"></div>
     <div class="island-orientation">Vers le magasin</div>
    </div>
    <div class="rayon-legend"><span class="rf-full">Plein</span><span class="rf-mid">50–99 %</span><span class="rf-low">&lt; 50 %</span><span class="rf-empty">Vide</span><span class="rf-unknown">Inconnu</span></div>
   </section>
   <section id="rayonPriorities" aria-label="Priorités du rayon"></section>
   <details class="rayon-config">
    <summary>Configurer le plan</summary>
    <div class="fridge-settings">
     <label>Position du frigo<select id="fridgeFaceSelect" aria-label="Face du frigo"></select></label>
     <button id="fridgeFaceSave">Enregistrer</button><small id="fridgeFaceNote"></small>
    </div>
    <div class="rayon-head-actions">
     <p id="rayonNotice" class="rayon-notice"></p>
     <button id="rayonAdopt" class="rayon-primary">Valider les placements proposés</button>
     <button id="rayonManage">Activer la gestion</button>
    </div>
   </details>
  </section>
  <section id="rayonFocus" class="rayon-focus" hidden>
   <div class="rayon-focus-title">
    <div><h2><span id="rayonFocusTitle"></span><small id="rayonSideName"></small></h2><p id="rayonFocusInfo"></p></div>
    <button id="rayonGoDlc" type="button" hidden>Voir les DLC</button>
   </div>
   <div class="rayon-tools">
    <div class="rayon-zoom" role="group" aria-label="Taille des paniers">
     <button data-rayon-zoom="compact" aria-label="Compact">Compact</button>
     <button data-rayon-zoom="normal" aria-label="Normal">Normal</button>
     <button data-rayon-zoom="large" aria-label="Grand">Grand</button>
    </div>
    <button class="rayon-primary" id="rayonAddShelf">Ajouter une étagère</button>
   </div>
  </section>
  <div id="rayonLive" class="sr-only" role="status"></div>
  <div id="rayonBoard" class="rayon-board"></div>`;
 tabs.parentNode.insertBefore(panel,tabs);
 $("rayonFocusBack").append(symbol("prev"));
 $("rayonHitPrev").append(symbol("prev"));$("rayonHitNext").append(symbol("next"));
 $("rayonHitPrev").onclick=()=>showHit(hitIndex<0?0:-1);
 $("rayonHitNext").onclick=()=>showHit(1);
 $("rayonClearHits").onclick=()=>{$("fleRayonSearch").value="";setMode("all");highlight=null;render()};
 $("rayonGoDlc").onclick=jumpDlc;
 $("cancelPlacement").onclick=cancelPlacement;
 $("rayonFocusBack").onclick=()=>{const saved=returnTo;returnTo=null;restoreView(saved)};
 mountLocator();
 window.addEventListener("scroll",refreshShortcuts,{passive:true});
 window.addEventListener("resize",refreshShortcuts);
 for(const z of zones()){
  const b=button(z.id==="fridge"?"Frigo":z.icon,()=>chooseFace(z.id,true));
  b.dataset.pickFace=z.id;b.title=z.label;b.setAttribute("aria-label",zoneName(z.id));
  if(z.id==="fridge")b.prepend(symbol("snow"));
  $("rayonFaceTabs").append(b);
  $("rayonZone").append(new Option(zoneName(z.id),z.id));
  if(z.id!=="fridge")$("fridgeFaceSelect").append(new Option(z.label,z.id));
 }
 $("rayonZone").append(new Option("Non placés","unplaced"));
 $("fridgeFaceSave").onclick=()=>{if(need())fire("fle:rayon-fridge-face",{face:$("fridgeFaceSelect").value})};
 let zoom="normal";try{zoom=localStorage.getItem("freshdesk-rayon-zoom")||"normal"}catch{}
 function applyZoom(value){
  if(!["compact","normal","large"].includes(value))value="normal";
  panel.dataset.zoom=value;
  if(focusFace&&highlight)reveal(highlight,false);
  panel.querySelectorAll("[data-rayon-zoom]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.rayonZoom===value)));
  try{localStorage.setItem("freshdesk-rayon-zoom",value)}catch{}
 }
 panel.querySelectorAll("[data-rayon-zoom]").forEach(b=>b.onclick=()=>applyZoom(b.dataset.rayonZoom));
 applyZoom(zoom);
 dialog=E("dialog","rayon-dialog");dialog.id="rayonDialog";
 dialog.innerHTML='<header><h2 id="rayonDialogTitle"></h2><button type="button" id="rayonClose" aria-label="Fermer" data-icon="close"></button></header><div id="rayonDetails"></div>';
 document.body.append(dialog);
 $("rayonClose").onclick=()=>dialog.close();
 dialog.addEventListener("click",e=>{if(e.target===dialog)dialog.close()});
 document.querySelectorAll("[data-rayon-open]").forEach(b=>b.onclick=()=>changeView(true));
 document.addEventListener("click",e=>{if(e.target.closest("[data-view],[data-stock-open]")){
  if(placing)cancelPlacement();changeView(false);
 }},true);
 document.addEventListener("keydown",e=>{if(open&&placing&&e.key==="Escape")cancelPlacement()});
 const toggle=$("rayonFilterToggle"),filters=$("rayonFilters");
 toggle.onclick=()=>{
  filters.hidden=!filters.hidden;toggle.setAttribute("aria-expanded",String(!filters.hidden));
  if(!filters.hidden&&filters.getBoundingClientRect().top<$("rayonSticky").getBoundingClientRect().bottom-1)window.scrollTo({top:0,behavior:"instant"});
 };
 $("resetRayon").onclick=resetFilters;
 $("islandUnplaced").onclick=()=>{setMode("unplaced");chooseFace("unplaced",true)};
 $("rayonManage").onclick=()=>need();
 $("rayonAdopt").onclick=()=>{if(need()&&confirm("Confirmer les placements proposés ? Les emplacements déjà enregistrés restent inchangés."))fire("fle:rayon-place",{type:"adopt"})};
 $("fleRayonSearch").oninput=()=>{
  if(!focusFace)returnTo=null;
  if(framePending)return;framePending=true;
  requestAnimationFrame(()=>{
   framePending=false;highlight=null;render();
   if(focusFace&&query()&&queryHits.length)showHit(1);
  });
 };
 $("rayonFilter").onchange=e=>{
  if(!focusFace)returnTo=null;
  mode=e.target.value;
  if(mode==="unplaced")chooseFace("unplaced",true);
  else if(zoneFilter==="unplaced")chooseFace("all");
  else {highlight=null;render()}
 };
 $("rayonShowLow").onclick=()=>{
  returnTo=null;setMode(mode==="low"?"all":"low");chooseFace("all",true);
 };
 $("rayonShowAll").onclick=resetFilters;
 $("rayonShowPlan").onclick=()=>showHome(true);
 $("rayonZone").onchange=e=>{
  const id=e.target.value;
  if(id==="unplaced")setMode("unplaced");
  if(id==="all"||id==="unplaced")returnTo=null;
  chooseFace(id,true);
 };
 $("rayonActive").onchange=e=>{onlyActive=e.target.checked;highlight=null;render()};
 window.addEventListener("fle:state",e=>{
  state=e.detail||state;
  if(open){
   document.querySelectorAll("[data-view],[data-stock-open]").forEach(b=>b.classList.remove("active"));
   document.querySelectorAll("[data-rayon-open]").forEach(b=>b.classList.add("active"));render();
  }
 });
 window.dispatchEvent(new Event("fle:request-state"));
}
function resetFilters(){
 onlyActive=false;$("rayonActive").checked=false;showHome();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount,{once:true});else mount();
})();

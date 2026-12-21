/* FreshDesk Rayon — uses the existing versioned catalogue and stock API. */
(function(){
"use strict";
const $=id=>document.getElementById(id),R=()=>window.FreshDeskRayon,E=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e},button=(txt,fn,cls="")=>{let b=E("button",cls,txt);b.type="button";b.onclick=fn;return b},fire=(name,detail)=>window.dispatchEvent(new CustomEvent(name,{detail}));
let state={products:[],server:false,admin:false,saving:false,conflict:false},open=false,selected=null,drag=null,mode="all",zoneFilter="all",onlyActive=true,dialog,focusFace=false;const shelfScroll=new Map();let framePending=false;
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
 const shelf=$("rayonBoard").querySelector('[data-shelf-level="'+count+'"]');
 if(!shelf)return;
 shelf.focus({preventScroll:true});
 shelf.scrollIntoView({block:"center",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
}
const fridgeZone={id:"fridge",label:"Frigo intégré · Produits frais",icon:"❄"};
function productArt(p){let node=E("span","crate-icon");node.innerHTML=window.FreshUI.art(p);return node}
function fillClass(v){return v===0?"rf-empty":v===25?"rf-low":v===75?"rf-mid":v===100?"rf-full":"rf-unknown"}
function changeView(next){open=next;document.body.classList.toggle("fle-rayon-mode",open);document.querySelectorAll("[data-rayon-open]").forEach(b=>b.classList.toggle("active",open));if(open){document.querySelectorAll("[data-view],[data-stock-open]").forEach(b=>b.classList.remove("active"));render()}}
function card(p,loc){const b=button("",()=>details(p.id),"rayon-product "+fillClass(p.shelfFill)+(loc.suggested?" suggested":""));b.draggable=allowed();b.dataset.product=p.id;b.title=p.name+" · "+R().fillLabel(p.shelfFill);identifyFacing(b,p);let top=E("div","rayon-product-top"),basket=E("div","rayon-basket");basket.setAttribute("aria-hidden","true");basket.innerHTML=window.FreshUI.art(p);top.append(basket,E("span","rayon-dot"));let bar=E("div","rayon-meter"),inner=E("span");inner.style.width=p.shelfFill===null||p.shelfFill===undefined?"0%":p.shelfFill+"%";bar.append(inner);b.append(top,E("strong","rayon-name",p.name),bar,E("small","rayon-fill",R().fillLabel(p.shelfFill)),E("small","rayon-reserve",known(p)?p.stock+" "+p.unit+" en réserve":"Réserve non comptée"));if(R().need(p))b.append(E("small","rayon-action-hint",known(p)&&p.stock>0?"Réassort possible":known(p)&&p.stock===0?"Réserve vide":"Réserve à vérifier"));if(loc.suggested)b.append(E("small","rayon-proposed","Placement proposé"));if(p.status==="paused")b.append(E("small","rayon-proposed","En pause"));b.addEventListener("dragstart",e=>{if(!allowed()){e.preventDefault();return}drag=p.id;e.dataTransfer.setData("text/plain",p.id);e.dataTransfer.effectAllowed="move";b.classList.add("dragging")});b.addEventListener("dragend",()=>{drag=null;b.classList.remove("dragging");document.querySelectorAll(".rayon-drop").forEach(x=>x.classList.remove("rayon-drop"))});return b}
function target(row,zone,level){row.addEventListener("dragover",e=>{if(!drag||!allowed())return;e.preventDefault();e.dataTransfer.dropEffect="move";row.classList.add("rayon-drop")});row.addEventListener("dragleave",e=>{if(!row.contains(e.relatedTarget))row.classList.remove("rayon-drop")});row.addEventListener("drop",e=>{e.preventDefault();row.classList.remove("rayon-drop");if(!drag||!need())return;const id=drag,before=e.target.closest("[data-product]")?.dataset.product;drag=null;if(id!==before){if(zone==="unplaced"){fire("fle:rayon-slot",{id,remove:true});return}const plan=R().shelfSlots(state.products,zone,level);let n=before?[...plan.slots].find(([,v])=>v===before)?.[0]:Array.from({length:plan.capacity},(_,i)=>i+1).find(i=>!plan.occupied.has(i)&&R().slotMove(state.products,id,zone,level,i));if(!n){alert("Aucun emplacement libre. Ouvre la face et ajoute un emplacement.");return}trySlot(id,zone,level,n)}})}
function chooseFace(id,scroll=false){focusFace=id!=="all"&&id!=="unplaced";zoneFilter=id;$("rayonZone").value=id;if(mode==="unplaced"&&id!=="unplaced"){mode="all";$("rayonFilter").value="all"}render();if(scroll)window.scrollTo({top:0,behavior:"instant"})}
function drawIsland(products,locs){
 const map=$("rayonIsland");map.replaceChildren();let all=[...facingIndex.values()].filter(p=>!onlyActive||p.status==="active");
 const titles={legumes:"Face A",fruits:"Face B",saison:"Face C · Vitrine",libre:"Face D · Magasin"};
 const lowCount=items=>countRefs(items.filter(R().need));
 function preview(items,limit){let grid=E("div","island-preview");for(const p of items.slice(0,limit)){let b=button("",()=>details(p.id),"island-crate "+fillClass(p.shelfFill));b.title=p.name+" · "+R().fillLabel(p.shelfFill);b.setAttribute("aria-label",b.title);identifyFacing(b,p);b.append(productArt(p),E("span","crate-name",p.name),E("i","crate-status"));grid.append(b)}return grid}
 function openFace(id){mode="all";$("rayonFilter").value="all";chooseFace(id,true)}
 function sort(items){return items.slice().sort((a,b)=>{let x=locs.get(a.id),y=locs.get(b.id);return x.level-y.level||x.order-y.order||a.name.localeCompare(b.name,"fr")})}
 function section(z){let items=sort(all.filter(p=>locs.get(p.id)?.zone===z.id)),isFridge=z.id==="fridge",isEnd=["saison","libre"].includes(z.id);let section=E("section","island-face island-"+z.id+(zoneFilter===z.id?" is-selected":""));
 let header=button("",()=>openFace(z.id),"island-face-head");header.setAttribute("aria-pressed",String(zoneFilter===z.id));header.append(E("strong","island-letter",isFridge?"❄ Petit frigo":titles[z.id]),E("span","island-hint",isFridge?"Frais & dates courtes":isEnd?"Petit côté":"Grand côté"));section.append(header);
 let shown=items.slice(0,isFridge?2:isEnd?4:6);if(shown.length)section.append(preview(shown,shown.length));else section.append(E("span","island-no-items",isFridge?"Aucun produit frais placé":"Aucun produit placé"));
 let footer=button("",()=>openFace(z.id),"island-face-foot");footer.append(E("span","",countRefs(items)+" réf."+(items.length>shown.length?" · +"+(items.length-shown.length)+" autres":"")),E("strong",lowCount(items)?"island-needs":"",""+(lowCount(items)?lowCount(items)+" à remplir":"Voir les produits")+" ›"));section.append(footer);
 if(isFridge){let lots=products.reduce((n,p)=>n+R().dlcValue(p.shelfDlc).length,0);let dlc=button("◷ "+lots+" lot"+(lots!==1?"s":"")+" DLC",()=>{openFace("fridge");requestAnimationFrame(()=>document.querySelector(".dlc-module")?.scrollIntoView({block:"start",behavior:"smooth"}))},"island-dlc-link");section.append(dlc)}
 return section}
 for(const z of R().zones){let face=section(z);if(z.id===R().fridgeFace(products)){let wrap=E("div","island-face-stack island-"+z.id);face.classList.remove("island-"+z.id);wrap.append(section(fridgeZone),face);map.append(wrap)}else map.append(face)}
 let center=E("div","island-center");center.append(E("span","","ÎLOT F&L"),E("small","","Vue du dessus"));map.append(center);$("islandFridge").setAttribute("aria-pressed",String(zoneFilter==="fridge"));$("islandUnplaced").setAttribute("aria-pressed",String(zoneFilter==="unplaced"));$("islandUnplaced").textContent="Non placés ("+all.filter(p=>locs.get(p.id)?.zone==="unplaced").length+")";
}
function render(){if(!open)return;const products=state.products||[],locs=R().placements(products),q=R().searchText($("fleRayonSearch").value);const active=products.filter(p=>p.status==="active"),low=active.filter(R().need),empty=active.filter(p=>p.shelfFill===0&&known(p)&&p.stock===0),unknown=active.filter(p=>p.shelfFill===null||p.shelfFill===undefined);
 $("rayonShowLow").textContent= "À remplir · "+low.length;$("rayonShowUnknown").textContent= "À vérifier · "+unknown.length;for(const [id,val] of [["rayonShowLow","low"],["rayonShowUnknown","unknown"],["rayonShowAll","all"]])$(id).setAttribute("aria-pressed",String(mode===val&&(val!=="all"||zoneFilter==="all"&&!q)));$("rayonCount").textContent=active.length;$("rayonEmpty").textContent=empty.length;
 const proposed=products.filter(p=>!p.shelfPlacement).length;$("rayonNotice").textContent=state.conflict?"Conflit de sauvegarde":state.saving||state.dirty?"Sauvegarde en cours…":proposed?proposed+" placement"+(proposed>1?"s proposés":" proposé")+" à vérifier":"";
 $("rayonNotice").hidden=!$("rayonNotice").textContent;
 $("rayonAdopt").disabled=!proposed||state.saving||state.conflict;$("rayonAdopt").hidden=!proposed;$("rayonManage").hidden=allowed();$("rayonManage").textContent=state.server&&!state.admin?"Activer la gestion":"Synchronisation en cours";
 const positions=R().facings(products);
 facingIndex=new Map(positions.map(p=>[p.id,p]));
 let filtered=positions.filter(p=>(!onlyActive||p.status==="active")&&(!q||R().searchText([p.name,p.category,p.note].join(" ")).includes(q))&&(mode==="all"||mode==="low"&&R().need(p)||mode==="empty"&&p.shelfFill===0||mode==="unknown"&&(p.shelfFill===null||p.shelfFill===undefined)||mode==="unplaced"&&locs.get(p.id)?.zone==="unplaced"));
 $("fleRayonPanel").classList.toggle("face-focused",focusFace);$("rayonFocus").hidden=!focusFace;if(focusFace)$("rayonFocusSwitch").value=zoneFilter;const isPlan=!focusFace&&zoneFilter==="all"&&mode==="all"&&!q;
 $("rayonOverview").hidden=!isPlan;
 $("rayonFilterToggle").classList.toggle("filtered",mode!=="all"||!onlyActive);
 if(isPlan)drawIsland(products,locs);
 $("fridgeFaceSelect").value=R().fridgeFace(products);$("fridgeFaceNote").textContent=products.some(p=>R().faceValue(p.rayonFridgeFace))?"Face enregistrée":"Face B proposée · bout côté vitrine";let board=$("rayonBoard");for(const sc of board.querySelectorAll("[data-shelf-scroll]"))shelfScroll.set(sc.dataset.shelfScroll,sc.scrollLeft);board.replaceChildren();board.classList.toggle("single-face",zoneFilter!=="all");let zones=R().zones.filter(z=>zoneFilter==="all"||zoneFilter===z.id);
 if(zoneFilter==="all"||zoneFilter==="fridge")zones=[...zones,fridgeZone];
 if(zoneFilter==="all"||zoneFilter==="unplaced")zones=[...zones,{id:"unplaced",label:"Non placés",icon:"＋"}];
 if(focusFace){renderFace(board,products,filtered,locs,zoneFilter);if(zoneFilter==="fridge")board.append(dlcPanel(products,q));for(const sc of board.querySelectorAll("[data-shelf-scroll]"))sc.scrollLeft=shelfScroll.get(sc.dataset.shelfScroll)||0;return}
 if(isPlan)return;
 for(const z of zones){const items=filtered.filter(p=>locs.get(p.id)?.zone===z.id);if(mode==="unplaced"&&z.id!=="unplaced")continue;if((q||mode!=="all")&&!items.length)continue;let module=E("section","rayon-module"+(z.id==="fridge"?" fridge-module":""));let head=E("div","rayon-module-head");head.append(E("span","",z.icon),E("h3","",z.label),E("small","",countRefs(items)+" réf."));module.append(head);
 for(const [level,label] of (z.id==="unplaced"?[[1,"Produits à placer"]]:levelsFor(z.id))){if((q||mode!=="all")&&!items.some(p=>z.id==="unplaced"||locs.get(p.id).level===level))continue;let shelf=E("div","rayon-shelf");shelf.append(E("div","rayon-shelf-label",label+" · "+countRefs(items.filter(p=>z.id==="unplaced"||locs.get(p.id).level===level))+" réf."));let slots=E("div","rayon-slots");let entries=items.filter(p=>z.id==="unplaced"||locs.get(p.id).level===level).sort((a,b)=>locs.get(a.id).order-locs.get(b.id).order||a.name.localeCompare(b.name,"fr"));for(const p of entries)slots.append(card(p,locs.get(p.id)));if(!entries.length)slots.append(E("div","rayon-vacant","Emplacement libre"));target(slots,z.id,level);shelf.append(slots);module.append(shelf)}board.append(module)}
 if(mode==="all"&&zoneFilter==="all"&&products.some(p=>R().dlcValue(p.shelfDlc).length&&R().searchText(p.name).includes(q)))board.append(dlcPanel(products,q));
 if(!board.children.length)board.append(E("p","rayon-vacant","Aucun produit ne correspond à ces filtres."));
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
  const q=R().searchText(search.value),locations=R().placements(state.products);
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
function renderFace(board,products,filtered,locs,zone){const z=[...R().zones,fridgeZone].find(x=>x.id===zone);if(!z)return;const title=$("rayonFocusTitle");title.textContent=z.label;let refs=[...facingIndex.values()].filter(p=>locs.get(p.id)?.zone===zone),shown=new Set(filtered.map(p=>p.id));
 const levels=levelsFor(zone),last=levels.length,add=$("rayonAddShelf");
 $("rayonFocusInfo").textContent=last+" étagères · "+countRefs(refs)+" réf. · "+countRefs(refs.filter(R().need))+" à remplir";
 add.disabled=last>=R().MAX_LEVELS||!products.length||state.saving||state.conflict;
 add.textContent=last>=R().MAX_LEVELS?"Maximum de "+last+" étagères":!products.length?"Ajoute un produit au catalogue":"＋ Ajouter une étagère";
 add.onclick=()=>changeShelf(zone,"add",last);
 let module=E("section","rayon-elevation"+(zone==="fridge"?" fridge-elevation":""));let top=E("div","elevation-top");top.append(E("span","","VUE DE FACE"),E("strong","",zone==="fridge"?"❄ Meuble réfrigéré":"Rayon fruits & légumes"));module.append(top);
 for(const [level,label] of levels){const plan=R().shelfSlots(products,zone,level);let shelf=E("section","elevation-shelf"),head=E("div","elevation-head"),info=E("div");
 shelf.dataset.shelfLevel=String(level);
 shelf.tabIndex=-1;
 shelf.setAttribute("aria-label",label);
 info.append(E("strong","",label),E("small","",plan.occupied.size+" / "+plan.capacity+" cases occupées · "+(plan.capacity-plan.occupied.size)+" libres"));const controls=E("div","elevation-controls");let minus=button("−",()=>{if(!need())return;if(plan.capacity<=Math.max(1,plan.max)){alert("Libère le dernier emplacement avant de réduire.");return}fire("fle:rayon-capacity",{zone,level,capacity:plan.capacity-1})});minus.title="Retirer le dernier emplacement libre";minus.disabled=plan.capacity<=Math.max(1,plan.max);let plus=button("+",()=>{if(need())fire("fle:rayon-capacity",{zone,level,capacity:plan.capacity+1})});plus.title="Ajouter un emplacement";
 for(const control of [minus,plus])control.setAttribute("aria-label",control.title+" · "+label);
 plus.disabled=plan.capacity>=3000;controls.append(minus,plus);head.append(info,controls);shelf.append(head);let track=E("div","elevation-scroll");track.dataset.shelfScroll=zone+":"+level;track.tabIndex=0;track.setAttribute("aria-label",label+" : défilement horizontal");let slots=E("div","elevation-slots");
 for(let n=1;n<=plan.capacity;n++){const id=plan.slots.get(n),p=id?find(id):null;if(!id&&plan.occupied.has(n))continue;const width=id?plan.widths.get(id):1;let frame=E("div","elevation-slot");frame.style.setProperty("--slot-span",String(width));frame.append(E("span","slot-number",String(n).padStart(2,"0")+(width>1?"–"+String(n+width-1).padStart(2,"0")+" · "+width+" cases":"")));if(p){let b=card(p,locs.get(id));if(!shown.has(id))b.classList.add("slot-muted");if(width>1)b.append(E("small","slot-width-label",width+" cases de large"));frame.append(b)}else{let b=button("",()=>openSlot(zone,level,n),"slot-empty");b.append(E("span","","＋"),E("strong","","Libre"),E("small","","Placer un produit"));frame.append(b)}frame.addEventListener("dragover",e=>{if(drag&&allowed()){e.preventDefault();frame.classList.add("rayon-drop")}});frame.addEventListener("dragleave",()=>frame.classList.remove("rayon-drop"));frame.addEventListener("drop",e=>{e.preventDefault();frame.classList.remove("rayon-drop");if(!drag||!need())return;let moved=drag;drag=null;trySlot(moved,zone,level,n)});slots.append(frame)}track.append(slots);
 shelf.append(track);
 if(level===last&&last>R().BASE_LEVELS&&!plan.occupied.size&&(!state.server||state.admin)){
  const remove=button("Retirer cette étagère vide",()=>changeShelf(zone,"remove",last),"rayon-remove-shelf");
  remove.disabled=state.saving||state.conflict;
  shelf.append(remove);
 }
 shelf.append(E("div","elevation-wood"));
 module.append(shelf)
 }
 board.append(module,E("p","rayon-tip","Fais défiler chaque étagère sur le côté. Les produits hors filtre restent en place, en grisé."))}
function dlcPanel(products,q){let section=E("section","rayon-module dlc-module"),head=E("div","rayon-module-head");head.append(E("span","","◷"),E("h3","","Frigo · Zone dates courtes (DLC)"));section.append(head,E("p","rayon-sub","Lots suivis séparément du stock de réserve. Vérifier la date réelle sur le produit."));let entries=products.flatMap(p=>R().dlcValue(p.shelfDlc).map(l=>({p,l}))).filter(({p})=>!q||R().searchText(p.name).includes(q)).sort((a,b)=>a.l.date.localeCompare(b.l.date));for(const {p,l} of entries){let status=R().dateStatus(l.date),b=button("",()=>details(p.id,"dlc"),"dlc-row "+status);b.append(E("strong","",p.name),E("span","",l.qty+" unités · "+l.date.split("-").reverse().join("/")),E("small","",({past:"DLC dépassée — à retirer",today:"DLC aujourd’hui",soon:"DLC proche",later:"À surveiller"})[status]));section.append(b)}if(!entries.length)section.append(E("p","rayon-vacant","Aucun lot DLC renseigné."));let choices=select([["","Choisir une référence"],...products.slice().sort((a,b)=>a.name.localeCompare(b.name,"fr")).map(p=>[p.id,p.name])],"");let add=button("Ajouter / modifier un lot",()=>{if(choices.value)details(choices.value,"dlc");else alert("Choisis un produit.")},"rayon-primary");section.append(makeLabel("Produit du catalogue",choices),add);return section}
function dlcEditor(host,p){let area=E("section","rayon-edit");area.append(E("h3","","Zone DLC du frigo"),E("p","rayon-sub","Indique les unités placées en dates courtes. Le stock de réserve reste inchangé."));const lots=R().dlcValue(p.shelfDlc);lots.forEach((lot,i)=>{let r=E("div","dlc-row "+R().dateStatus(lot.date));r.append(E("strong","",lot.date.split("-").reverse().join("/")+" · "+lot.qty+" unités"),button("Retirer du suivi",()=>{if(!need()||!confirm("Retirer ce lot du suivi DLC ? Aucun stock ne sera modifié."))return;fire("fle:rayon-dlc",{id:p.id,lots:lots.filter((_,j)=>j!==i)});details(p.id,"dlc")}));area.append(r)});let date=E("input"),qty=E("input");date.type="date";qty.type="number";qty.min="1";qty.max="100000";qty.step="1";qty.value="1";area.append(makeLabel("Date limite de consommation",date),makeLabel("Nombre d’unités",qty),button("Ajouter au suivi DLC",()=>{if(!need())return;const n=Number(qty.value);if(!R().dateValue(date.value)||!Number.isSafeInteger(n)||n<1||n>100000||lots.length>=30){alert("Indique une date et une quantité valides (30 lots maximum par référence).");return}fire("fle:rayon-dlc",{id:p.id,lots:[...lots,{date:date.value,qty:n}]});details(p.id,"dlc")},"rayon-primary"));host.append(area)}
function details(id,initial){
 const p=find(id);if(!p)return;
 const refId=referenceId(p),product=state.products.find(item=>item.id===refId);
 if(!product)return;
 const start=initial||(dialog.open&&id===selected&&dialog.querySelector('[data-section][aria-pressed=true]')?.dataset.section)||"placement";
 selected=id;let loc=R().placements(state.products).get(id);let host=$("rayonDetails");host.replaceChildren();$("rayonDialogTitle").textContent=p.name+(ordinal(p)?" · "+ordinal(p)+"/2":"");host.append(E("p","rayon-sub",p.category+" · "+(known(p)?p.stock+" "+p.unit+" en réserve":"Réserve non inventoriée")+(p.qty>0?" · "+p.qty+" "+p.unit+" en commande":"")));
 let fills=E("div","rayon-fill-options");for(const [val,label] of [[0,"Vide"],[25,"< 50 %"],[75,"50–99 %"],[100,"Plein"]])fills.append(button(label,()=>{if(!need())return;fire("fle:shelf-set",{id:refId,value:val});details(id)},"rayon-fill-btn "+fillClass(val)+(p.shelfFill===val?" current":"")));host.append(E("h3","","Remplissage observé"),fills,button("Non renseigné",()=>{if(!need())return;fire("fle:shelf-set",{id:refId,value:""});details(id)},"rayon-link"));
 const row=E("div","rayon-detail-actions");row.append(button("Ajuster la réserve",()=>{if(!need())return;dialog.close();fire("fle:stock-edit",{id:refId})}),button("Statistiques",()=>{dialog.close();fire("fle:insights-open",{id:refId})}));host.append(row);
 const sectionNav=E("div","rayon-detail-nav");
 sectionNav.setAttribute("role","group");
 sectionNav.setAttribute("aria-label","Gérer le produit en rayon");
 host.append(sectionNav);
 const area=E("section","rayon-edit");
 const positionNote=E("p","rayon-sub");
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
  const other=p.secondaryOf?product.shelfPlacement:product.secondPlacement;
  positionNote.textContent=next?"La première case est conservée. Choisis une autre case libre.":other?"Autre emplacement · "+positionText(other)+". Stock et remplissage communs.":loc.suggested?"Emplacement proposé.":positionText(loc);
  refreshLevels();
 }
 zone.onchange=refreshLevels;level.onchange=width.onchange=refreshSlots;
 area.append(positionNote,toggleCopy,makeLabel("Face de l’îlot",zone),makeLabel("Étagère",level),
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
 let panel=E("section","rayon-panel");panel.id="fleRayonPanel";panel.innerHTML=`
  <header class="page-hero">
   <div><small class="kicker">Plan du magasin</small><h1>Rayon</h1>
   <p><strong id="rayonCount">0</strong> réf. actives · <strong id="rayonEmpty">0</strong> en rupture</p></div>
   <div class="illustration" aria-hidden="true"></div>
  </header>
  <div class="search-strip">
   <label class="search-box" data-icon="search"><input type="search" id="fleRayonSearch" placeholder="Rechercher en rayon" aria-label="Rechercher en rayon" autocomplete="off"></label>
   <button id="rayonFilterToggle" class="filter-toggle" aria-label="Filtres du rayon" aria-expanded="false" aria-controls="rayonFilters" data-icon="filter"><span>Filtres</span></button>
  </div>
  <div id="rayonFilters" class="filters" hidden>
   <label>Remplissage<select id="rayonFilter" aria-label="Filtrer les produits"><option value="all">Tous les remplissages</option><option value="low">À réapprovisionner</option><option value="empty">Rayon vide</option><option value="unknown">À contrôler</option><option value="unplaced">Non placés</option></select></label>
   <label class="rayon-check"><input type="checkbox" id="rayonActive" checked> Actifs uniquement</label>
   <button type="button" class="text-btn" id="resetRayon">Réinitialiser</button>
  </div>
  <div class="rayon-navigation">
   <div class="rayon-quick-actions" role="group" aria-label="Priorités en rayon">
    <button id="rayonShowAll">Plan</button>
    <button id="rayonShowLow">À remplir</button><button id="rayonShowUnknown">À vérifier</button>
   </div>
   <div class="rayon-direct">
    <select id="rayonZone" aria-label="Accéder à une face"><option value="all">Toutes les faces</option></select>
    <button type="button" id="islandFridge">Frigo / DLC</button>
   </div>
  </div>
  <section class="island-overview" id="rayonOverview" aria-label="Îlot fruits et légumes vu de dessus">
   <div class="island-heading"><div><strong>Vue du dessus</strong><small>Choisis un côté pour voir ses étagères.</small></div>
    <div class="island-actions"><button type="button" id="islandUnplaced">Non placés</button></div>
   </div>
   <div class="rayon-legend"><span><i class="rf-full"></i> Plein</span><span><i class="rf-mid"></i> 50–99 %</span><span><i class="rf-low"></i> &lt; 50 %</span><span><i class="rf-empty"></i> Vide</span><span><i class="rf-unknown"></i> Inconnu</span></div><div class="island-orientation">VITRINE / ENTRÉE</div><div class="island-map" id="rayonIsland"></div><div class="island-orientation">VERS LE MAGASIN</div><details class="rayon-config"><summary>Configurer la position du frigo</summary><div class="fridge-settings"><label>Face du frigo <select id="fridgeFaceSelect" aria-label="Face du frigo"></select></label><button type="button" id="fridgeFaceSave">Enregistrer</button><small id="fridgeFaceNote"></small></div></details>
   <div class="rayon-head-actions">
    <p id="rayonNotice" class="rayon-notice"></p>
    <button type="button" id="rayonAdopt" class="rayon-primary">Valider les placements</button>
    <button type="button" id="rayonManage">Activer la gestion</button>
   </div>
  </section>
  <section id="rayonFocus" class="rayon-focus" hidden><div class="rayon-focus-nav"><button type="button" id="rayonFocusBack">← Plan général</button><select id="rayonFocusSwitch" aria-label="Changer de face"></select></div><div class="rayon-focus-title"><div><h2 id="rayonFocusTitle"></h2><p id="rayonFocusInfo"></p></div><div class="rayon-zoom" role="group" aria-label="Taille des paniers"><button type="button" data-rayon-zoom="compact" aria-pressed="false">Compact</button><button type="button" data-rayon-zoom="normal" aria-pressed="true">Normal</button><button type="button" data-rayon-zoom="large" aria-pressed="false">Grand</button></div><button type="button" class="rayon-primary" id="rayonAddShelf">＋ Ajouter une étagère</button></div></section><div id="rayonBoard" class="rayon-board"></div>`;tabs.parentNode.insertBefore(panel,tabs);
 for(const z of [...R().zones,fridgeZone]){let o=E("option","",z.id==="fridge"?"Frigo intégré":z.short);o.value=z.id;$("rayonFocusSwitch").append(o)}$("rayonFocusBack").onclick=()=>{$("fleRayonSearch").value="";mode="all";$("rayonFilter").value="all";chooseFace("all",true)};$("rayonFocusSwitch").onchange=e=>chooseFace(e.target.value,true);let zoom="normal";try{zoom=localStorage.getItem("freshdesk-rayon-zoom")||"normal"}catch{};function applyZoom(value){if(!["compact","normal","large"].includes(value))value="normal";$("fleRayonPanel").dataset.zoom=value;document.querySelectorAll("[data-rayon-zoom]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.rayonZoom===value)));try{localStorage.setItem("freshdesk-rayon-zoom",value)}catch{}}document.querySelectorAll("[data-rayon-zoom]").forEach(b=>b.onclick=()=>applyZoom(b.dataset.rayonZoom));applyZoom(zoom);
 for(const z of [...R().zones,fridgeZone,{id:"unplaced",label:"Non placés"}]){let o=E("option","",z.id==="fridge"?"Frigo intégré":z.short||z.label);o.value=z.id;$("rayonZone").append(o)}
 for(const z of R().zones){let o=E("option","",z.label);o.value=z.id;$("fridgeFaceSelect").append(o)}$("fridgeFaceSave").onclick=()=>{if(need())fire("fle:rayon-fridge-face",{face:$("fridgeFaceSelect").value})};$("islandFridge").onclick=()=>{mode="all";$("rayonFilter").value="all";chooseFace("fridge",true)};
 dialog=E("dialog","rayon-dialog");dialog.id="rayonDialog";dialog.innerHTML='<header><h2 id="rayonDialogTitle"></h2><button type="button" id="rayonClose" aria-label="Fermer" data-icon="close"></button></header><div id="rayonDetails"></div>';document.body.append(dialog);$("rayonClose").onclick=()=>dialog.close();dialog.addEventListener("click",e=>{if(e.target===dialog)dialog.close()});
 document.querySelectorAll("[data-rayon-open]").forEach(b=>b.onclick=()=>changeView(true));document.addEventListener("click",e=>{if(e.target.closest("[data-view],[data-stock-open]"))changeView(false)},true);
 const toggle=$("rayonFilterToggle"),filters=$("rayonFilters");
 toggle.onclick=()=>{
  filters.hidden=!filters.hidden;
  toggle.setAttribute("aria-expanded",String(!filters.hidden));
  if(!filters.hidden&&filters.getBoundingClientRect().top<document.querySelector('.top').offsetHeight+55)window.scrollTo({top:0,behavior:"instant"});
 };
 $("resetRayon").onclick=()=>{mode="all";$("rayonFilter").value="all";$("fleRayonSearch").value="";onlyActive=true;$("rayonActive").checked=true;render()};
 $("islandUnplaced").onclick=()=>{mode="all";$("rayonFilter").value="all";chooseFace("unplaced",true)};$("rayonManage").onclick=()=>need();$("rayonAdopt").onclick=()=>{if(need()&&confirm("Enregistrer les emplacements proposés pour les produits non encore placés ? Les emplacements déjà enregistrés restent inchangés."))fire("fle:rayon-place",{type:"adopt"})};
 $("fleRayonSearch").oninput=()=>{if(framePending)return;framePending=true;requestAnimationFrame(()=>{framePending=false;render()})};$("rayonFilter").onchange=e=>{mode=e.target.value;if(mode==="unplaced")chooseFace("unplaced",true);else if(zoneFilter==="unplaced")chooseFace("all");else render()};for(const [id,value] of [["rayonShowLow","low"],["rayonShowUnknown","unknown"],["rayonShowAll","all"]])$(id).onclick=()=>{if(value==="all")$("fleRayonSearch").value="";mode=value;$("rayonFilter").value=value;chooseFace("all",true)};$("rayonZone").onchange=e=>{if(e.target.value==="unplaced"){mode="all";$("rayonFilter").value="all"}chooseFace(e.target.value,true)};$("rayonActive").onchange=e=>{onlyActive=e.target.checked;render()};
 window.addEventListener("fle:state",e=>{state=e.detail||state;if(open){document.querySelectorAll("[data-view],[data-stock-open]").forEach(b=>b.classList.remove("active"));document.querySelectorAll("[data-rayon-open]").forEach(b=>b.classList.add("active"));render()}});window.dispatchEvent(new Event("fle:request-state"));
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount,{once:true});else mount();
})();

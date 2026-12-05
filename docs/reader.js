"use strict";
const $=id=>document.getElementById(id);
const storage={
 get(key){try{return localStorage.getItem("vodoprovod:"+key)}catch{return null}},
 set(key,value){try{localStorage.setItem("vodoprovod:"+key,value)}catch{}}
};
let font=Math.max(16,Math.min(32,Number(storage.get("font"))||20));
function setFont(n){font=Math.max(16,Math.min(32,n));document.documentElement.style.setProperty("--size",font+"px");storage.set("font",font);$("smaller").disabled=font<=16;$("larger").disabled=font>=32}
function setTheme(theme){document.documentElement.dataset.theme=theme;storage.set("theme",theme);$("theme").textContent=theme==="dark"?"Светлая тема":"Тёмная тема";$("theme").setAttribute("aria-pressed",String(theme==="dark"))}
setFont(font);
setTheme(storage.get("theme")||(matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light"));
$("smaller").addEventListener("click",()=>setFont(font-2));$("larger").addEventListener("click",()=>setFont(font+2));
$("theme").addEventListener("click",()=>setTheme(document.documentElement.dataset.theme==="dark"?"light":"dark"));
const resize=()=>document.documentElement.style.setProperty("--bar-height",document.querySelector(".toolbar").offsetHeight+"px");
resize();window.addEventListener("resize",resize);
if("ResizeObserver" in window)new ResizeObserver(resize).observe(document.querySelector(".toolbar"));
const get=async(path,type="json")=>{const r=await fetch(path,{cache:"no-cache"});if(!r.ok)throw Error(path+": "+r.status);return type==="text"?r.text():r.json()};
let highlighted=null, ready=false, release=null, paragraphs=[], lastSave=0;
let catalog=null, books=[], activeBook=null, manifests=new Map(), activeView="book", characterData=null, loadedChapterTexts=[];
function urlFor(bookId=activeBook?.id, id="", view="book"){
 const url=new URL(location.pathname,location.origin);
 if(bookId)url.searchParams.set("book",bookId);
 if(view==="characters")url.searchParams.set("view","characters");
 if(id)url.hash=encodeURIComponent(id);
 return url.pathname+url.search+url.hash;
}
function ownerOf(id){
 if(!id)return null;
 // Legacy named anchors in the split 1996 chapter have a different prefix.
 for(const b of books){for(const item of manifests.get(b.id)||[]){if(item.legacyTargets?.includes(id))return b}}
 let best=null, length=-1;
 for(const b of books){for(const item of manifests.get(b.id)||[]){
  if((id===item.id||id.startsWith(item.id+"-"))&&item.id.length>length){best=b;length=item.id.length}
 }}
 return best;
}
function isCharacter(id){return id?.startsWith("character-")&&id!=="character-library"}
function validTarget(id){return !!$(id)||!!ownerOf(id)||isCharacter(id)||id==="feedback-help"||id==="top"}
function linkTo(id){
 if(isCharacter(id))return urlFor(activeBook.id,id,"characters");
 const b=ownerOf(id)||activeBook;
 return urlFor(b.id,id,"book");
}
function navigateBook(bookId){location.assign(urlFor(bookId))}
function navigateTarget(id,mark=true){
 if(isCharacter(id)&&activeView!=="characters"){location.assign(linkTo(id));return}
 const b=ownerOf(id);
 if((b&&b.id!==activeBook.id)||(!isCharacter(id)&&activeView==="characters"&&id!=="top")){location.assign(linkTo(id));return}
 if(!$(id))return;
 const url=activeView==="characters"?urlFor(activeBook.id,id,"characters"):urlFor(activeBook.id,id);
 if(location.pathname+location.search+location.hash!==url)history.pushState(null,"",url);
 jump(id,{mark});$("toc-menu").open=false;
}
function selectOption(value,label){const o=document.createElement("option");o.value=value;o.textContent=label;return o}
function setupHeader(){
 $("download-fb2").hidden=false;
 $("cycle-select").replaceChildren(...catalog.cycles.map(c=>selectOption(c.id,c.title)));
 $("cycle-select").value=activeBook.cycle.id;
 $("book-select").replaceChildren(...activeBook.cycle.books.map(b=>selectOption(b.id,b.title)));
 $("book-select").value=activeBook.id;
 $("cycle-select").disabled=false;$("book-select").disabled=false;
 $("cycle-select").addEventListener("change",()=>{
  const c=catalog.cycles.find(x=>x.id===$("cycle-select").value);
  if(c){const remembered=storage.get("cycle-book:"+c.id);navigateBook(c.books.find(b=>b.id===remembered)?.id||c.books[0].id)}
 });
 $("book-select").addEventListener("change",()=>navigateBook($("book-select").value));
 $("current-book").textContent=activeBook.title;
 $("current-book").href=urlFor(activeBook.id,"top");
 $("current-chapter").textContent="Начало книги";
 $("book-title").textContent=activeBook.title;$("book-subtitle").textContent=activeBook.subtitle||"";
 $("cycle-title").textContent=activeBook.cycle.title.toUpperCase();
 $("characters-link").href=urlFor(activeBook.id,"","characters");
 $("back-to-book").href=urlFor(activeBook.id,storage.get("position:"+activeBook.id)||"");
 document.title=activeBook.title+" · "+activeBook.cycle.title;
 resize();
}
function setupCharacterLibrary(data){
 $("download-fb2").hidden=true;
 characterData=data;const list=data.characters||[];
 document.querySelector(".intro").hidden=true;$("book").hidden=true;$("reader-footer").hidden=true;
 $("feedback-button").hidden=true;$("toc-menu").hidden=true;$("smaller").hidden=true;$("larger").hidden=true;
 $("progress").hidden=true;$("character-library").hidden=false;
 $("current-chapter").textContent="Библиотека персонажей";
 $("characters-link").textContent="К книге";$("characters-link").href=$("back-to-book").href;
 document.title="Библиотека персонажей · Литературные циклы";
 $("library-description").textContent=data.description||"Общий справочник персонажей.";
 $("character-cycle").replaceChildren(selectOption("all","Все циклы"),...catalog.cycles.map(c=>selectOption(c.id,c.title)));
 const byBook=new Map(books.map(b=>[b.id,b])),byCharacter=new Map(list.map(c=>[c.id,c]));
 const cyclesFor=c=>[...new Set((c.appearances||[]).map(a=>byBook.get(a.book)?.cycle.id).filter(Boolean))];
 const issueBase="https://github.com/DOHC/vodoprovod-pocarski-pages/issues/new";
 function issue(title,body){return issueBase+"?title="+encodeURIComponent(title)+"&body="+encodeURIComponent(body)}
 function node(tag,txt,cls){const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n}
 function card(c){
  const box=node("article",undefined,"character-card");box.id="character-"+c.id;
  const title=node("h2",c.name);box.append(title);
  box.append(node("p",c.role||"","character-role"));
  const labels=node("div",undefined,"character-tags");
  for(const id of cyclesFor(c))labels.append(node("span",catalog.cycles.find(x=>x.id===id)?.title||id,"character-tag"));
  if(cyclesFor(c).length>1)labels.append(node("span","Пересечение циклов","character-tag shared"));
  box.append(labels);
  if(c.aliases?.length)box.append(node("p","Имена и прозвища: "+c.aliases.join(", "),"character-aliases"));
  box.append(node("p",c.description||""));
  if(c.notes)box.append(node("p",c.notes,"character-notes"));
  if(c.relations?.length){
   box.append(node("h3","Связи"));
   const rel=node("ul",undefined,"character-relations");
   for(const r of c.relations){const other=byCharacter.get(r.id);if(!other)continue;const li=node("li"),a=node("a",other.name);a.href=urlFor(activeBook.id,"character-"+r.id,"characters");
    a.addEventListener("click",e=>{e.preventDefault();$("character-search").value="";$("character-cycle").value="all";$("shared-only").checked=false;render();navigateTarget("character-"+r.id,false)});
    li.append(node("span",r.label+": "),a);rel.append(li)
   }box.append(rel);
  }
  box.append(node("h3","Появления в книгах"));
  const links=node("ul",undefined,"character-appearances");
  for(const ap of c.appearances||[]){const b=byBook.get(ap.book);if(!b)continue;const li=node("li"),a=node("a",b.title+" · "+ap.label);a.href=urlFor(ap.book,ap.target);li.append(a);if(ap.note)li.append(node("small",ap.note));links.append(li)}
  box.append(links);
  const action=node("a","✎ Предложить правку персонажа ↗","feedback-action primary");
  const cardURL=new URL(urlFor(activeBook.id,box.id,"characters"),location.origin).href;
  action.href=issue("[Персонаж] "+c.name,["**Тип:** Правка персонажа","**Персонаж:** "+c.name,"**ID:** "+c.id,"**Редакция:** "+release.revision,"**Карточка:** "+cardURL,"","### Предлагаемая правка","","### Обоснование (книга, глава, цитата)",""].join("\n"));
  action.target="_blank";action.rel="noopener noreferrer";box.append(action);return box
 }
 function render(){
  const q=$("character-search").value.trim().toLocaleLowerCase("ru"),cycle=$("character-cycle").value,shared=$("shared-only").checked;
  const found=list.filter(c=>(!q||[c.name,c.role,c.description,c.notes,...(c.aliases||[])].filter(Boolean).join(" ").toLocaleLowerCase("ru").includes(q))&&(cycle==="all"||cyclesFor(c).includes(cycle))&&(!shared||cyclesFor(c).length>1));
  $("character-count").textContent="Найдено: "+found.length+" из "+list.length;
  $("character-cards").replaceChildren(...found.map(card));
  if(!found.length)$("character-cards").append(node("p","Ничего не найдено. Измените поиск или фильтры."));
 }
 $("character-search").addEventListener("input",render);$("character-cycle").addEventListener("change",render);$("shared-only").addEventListener("change",render);
 $("add-character").href=issue("[Персонаж] Новый персонаж","**Тип:** Добавление персонажа\n**Редакция:** "+release.revision+"\n\n### Имя и прозвища\n\n### Описание и связи\n\n### Книга, глава и цитата\n");
 render();resize();
}
function targetId(){try{return decodeURIComponent(location.hash.slice(1))}catch{return ""}}
function jump(id,{mark=true,smooth=true}={}){
 const el=$(id);if(!el)return false;
 if(window.CSS&&CSS.highlights)CSS.highlights.delete("reader-feedback-quote");
 if(highlighted){highlighted.classList.remove("changed");highlighted=null}
 if(mark&&el.matches("p,.scene-break")){el.classList.add("changed");highlighted=el}
 el.scrollIntoView({block:"start",behavior:smooth&&!matchMedia("(prefers-reduced-motion: reduce)").matches?"smooth":"auto"});
 return true;
}
function go(id,mark=true){navigateTarget(id,mark)}
function panel(open){$("change-panel").hidden=!open;$("toggle-changes").setAttribute("aria-expanded",String(open));if(open&&release){storage.set("seen",release.revision);$("new-badge").hidden=true}}
$("toggle-changes").addEventListener("click",()=>panel($("change-panel").hidden));
$("close-changes").addEventListener("click",()=>{panel(false);$("toggle-changes").focus()});
document.addEventListener("keydown",e=>{if(e.key==="Escape"){panel(false);$("toc-menu").open=false}});
window.addEventListener("hashchange",()=>{
 if(!ready)return;const id=targetId(),owner=ownerOf(id);
 if((owner&&owner.id!==activeBook.id)||(isCharacter(id)&&activeView!=="characters")||(!isCharacter(id)&&activeView==="characters"&&owner)){location.replace(linkTo(id));return}
 jump(id,{mark:true,smooth:false})
});

function xmlEscape(value){
 return String(value??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
}
function downloadFb2(){
 if(!activeBook||!loadedChapterTexts.length)return;
 const manifest=manifests.get(activeBook.id)||[];
 const sections=manifest.map((item,i)=>{
  const blocks=(loadedChapterTexts[i]||"").replace(/\r\n/g,"\n").trim().split(/\n\s*\n/);
  let title=item.title||"Глава",body=[];
  for(const raw of blocks){
   const t=raw.trim();if(!t)continue;
   if(/^<!--\s*anchor:/.test(t))continue;
   if(/^#\s+/.test(t)){title=t.replace(/^#\s+/,"");continue}
   if(/^\*\s*\*\s*\*$/.test(t)){body.push("<empty-line/>");continue}
   if(/^\*[^*]+\*$/.test(t)){body.push("<p><emphasis>"+xmlEscape(t.slice(1,-1))+"</emphasis></p>");continue}
   body.push("<p>"+xmlEscape(t.replace(/\n/g," "))+"</p>");
  }
  return "<section><title><p>"+xmlEscape(title)+"</p></title>"+body.join("")+"</section>";
 }).join("\n");
 const title=xmlEscape(activeBook.title);
 const xml='<?xml version="1.0" encoding="UTF-8"?>\n'+
 '<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">\n'+
 '<description><title-info><genre>other</genre><author><nickname>ПеАС</nickname></author><book-title>'+title+'</book-title><lang>ru</lang></title-info>'+
 '<document-info><author><nickname>Читательская библиотека</nickname></author><program-used>Читательская библиотека ПеАС</program-used><date value="2026-12-05">5 декабря 2026</date><id>'+xmlEscape(activeBook.id)+'</id><version>1.0</version></document-info></description>\n'+
 '<body><title><p>'+title+'</p></title>'+sections+'</body>\n</FictionBook>';
 const blob=new Blob([xml],{type:"application/x-fictionbook+xml;charset=utf-8"});
 const url=URL.createObjectURL(blob),a=document.createElement("a");
 const filename=(activeBook.shortTitle||activeBook.title).replace(/[\\/:*?"<>|]+/g," ").trim().replace(/\s+/g,"-")+".fb2";
 a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);
}
$("download-fb2").addEventListener("click",downloadFb2);

function chapter(item,md){
 const section=document.createElement("section");section.className="chapter";section.id=item.id;section.dataset.title=item.title;
 let idx=0,pending=null;
 const blocks=md.replace(/\r\n/g,"\n").trim().split(/\n\s*\n/);
 for(const block of blocks){
  const t=block.trim();if(!t)continue;
  const anchor=t.match(/^<!--\s*anchor:\s*([a-z0-9][a-z0-9-]*)\s*-->$/);
  if(anchor){pending=anchor[1];continue}
  if(/^#\s+/.test(t)){const h=document.createElement("h2");h.textContent=t.replace(/^#\s+/,"");section.append(h);continue}
  const el=document.createElement("p");idx++;
  el.id=(pending?(item.anchorPrefix||item.id):item.id)+"-"+(pending||"p"+String(idx).padStart(3,"0"));pending=null;
  if(/^\*\s*\*\s*\*$/.test(t)){el.className="scene-break";el.textContent="✦ ✦ ✦";el.setAttribute("aria-label","Новая сцена")}
  else if(/^\*[^*]+\*$/.test(t)){el.className="date";el.textContent=t.slice(1,-1)}
  else{el.textContent=t.replace(/\n/g," ")}
  section.append(el);paragraphs.push(el);
 }
 return section;
}
function renderChanges(data){
 release=data;
 const date=new Intl.DateTimeFormat("ru-RU",{dateStyle:"long"}).format(new Date(data.date+"T12:00:00"));
 $("edition").textContent="Редакция от "+date;$("footer-edition").textContent=date;
 $("change-date").textContent="Редакция от "+date;
 const unseen=storage.get("seen")!==data.revision;
 $("new-badge").hidden=!unseen;
 const frag=document.createDocumentFragment();
 for(const entry of data.entries.slice(0,20)){
  const a=document.createElement("a");a.className="change-item";a.href=linkTo(entry.target);
  const title=document.createElement("strong");title.textContent=entry.title;
  const p=document.createElement("p");p.textContent=entry.text;
  const jumpLabel=document.createElement("span");jumpLabel.className="jump";
  const valid=validTarget(entry.target);jumpLabel.textContent=valid?"Перейти к фрагменту →":"Фрагмент недоступен";
  if(!valid){a.removeAttribute("href");a.setAttribute("aria-disabled","true")}
  else a.addEventListener("click",e=>{e.preventDefault();panel(false);go(entry.target,true)});
  a.append(title,p,jumpLabel);frag.append(a)
 }
 $("change-items").replaceChildren(frag);
 if(unseen&&!targetId()&&activeView==="book")panel(true)
}
function updateProgress(){
 if(activeView!=="book")return;
 const max=document.documentElement.scrollHeight-innerHeight;
 const percent=max>0?Math.min(100,Math.max(0,Math.round(scrollY/max*100))):0;
 $("progress-fill").style.width=percent+"%";$("progress").setAttribute("aria-valuenow",percent);
 if(!ready||!paragraphs.length)return;
 const edge=document.querySelector(".toolbar").offsetHeight+30;
 if($("book").getBoundingClientRect().top>edge){if($("current-chapter").textContent!=="Начало книги")$("current-chapter").textContent="Начало книги";return}
 let low=0,high=paragraphs.length-1;
 while(low<high){const mid=Math.floor((low+high)/2);if(paragraphs[mid].getBoundingClientRect().bottom<=edge)low=mid+1;else high=mid}
 const p=paragraphs[low];if(!p)return;
 const section=p.closest(".chapter");const title=section?.dataset.title||"";
 if(title&&$("current-chapter").textContent!==title)$("current-chapter").textContent=title;
 if(Date.now()-lastSave>=450){storage.set("position:"+activeBook.id,p.id);lastSave=Date.now()}
}
window.addEventListener("scroll",updateProgress,{passive:true});
window.addEventListener("pagehide",()=>{lastSave=0;updateProgress()});
async function init(){
 try{
  const [catalogData,data]=await Promise.all([get("catalog.json"),get("changes.json")]);catalog=catalogData;
  books=catalog.cycles.flatMap(c=>c.books.map(b=>({...b,cycle:c})));
  await Promise.all(books.map(async b=>manifests.set(b.id,await get(b.manifest))));
  const params=new URLSearchParams(location.search),target=targetId();
  activeView=params.get("view")==="characters"||isCharacter(target)?"characters":"book";
  const requested=params.get("book"),owner=ownerOf(target)||ownerOf(params.get("ch"));
  activeBook=(activeView==="book"&&owner)||books.find(b=>b.id===requested)||books.find(b=>b.id===storage.get("active-book"))||books.find(b=>b.id===catalog.defaultBook)||books[0];
  if(!activeBook)throw Error("Empty library");
  setupHeader();release=data;
  if(activeView==="characters"){
   setupCharacterLibrary(await get(catalog.characters));ready=true;renderChanges(data);
   if(isCharacter(target))requestAnimationFrame(()=>jump(target,{mark:false,smooth:false}));
   return;
  }
  storage.set("active-book",activeBook.id);storage.set("cycle-book:"+activeBook.cycle.id,activeBook.id);
  const manifest=manifests.get(activeBook.id);
  const texts=await Promise.all(manifest.map(item=>get(item.file,"text")));\n  loadedChapterTexts=texts; $("download-fb2").disabled=false;
  const frag=document.createDocumentFragment(),nav=document.createDocumentFragment();
  manifest.forEach((item,i)=>{frag.append(chapter(item,texts[i]));const a=document.createElement("a");a.href=urlFor(activeBook.id,item.id);a.textContent=item.title;a.addEventListener("click",e=>{e.preventDefault();go(item.id,false)});nav.append(a)});
  $("book").replaceChildren(frag);$("toc").replaceChildren(nav);ready=true;
  $("book").dataset.bookId=activeBook.id;$("book").dataset.bookTitle=activeBook.title;$("book").dataset.cycleTitle=activeBook.cycle.title;
  $("book").dataset.revision=data.revision;
  renderChanges(data);
  const position=storage.get("position:"+activeBook.id)||(activeBook.id===catalog.defaultBook?storage.get("position"):null);
  if(position&&$(position)){$("resume").href=urlFor(activeBook.id,position);$("resume").hidden=false;$("resume").addEventListener("click",e=>{e.preventDefault();go(position,false)})}
  $("start").href=urlFor(activeBook.id,manifest[0].id);
  $("start").addEventListener("click",e=>{e.preventDefault();go(manifest[0].id,false)});
  if(target&&!params.has("q"))requestAnimationFrame(()=>{jump(target,{smooth:false});updateProgress()});
  else updateProgress();
  document.dispatchEvent(new CustomEvent("reader:ready"));
 }catch(e){console.error(e);const error=document.createElement("p");error.textContent="Не удалось загрузить библиотеку. Обновите страницу или откройте её позже.";if(!ready)$("book").replaceChildren(error);$("edition").textContent="Редакция недоступна";$("change-items").textContent="Не удалось загрузить список изменений."}
}
init();

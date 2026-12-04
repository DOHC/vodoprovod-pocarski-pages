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
function targetId(){try{return decodeURIComponent(location.hash.slice(1))}catch{return ""}}
function jump(id,{mark=true,smooth=true}={}){
 const el=$(id);if(!el)return false;
 if(window.CSS&&CSS.highlights)CSS.highlights.delete("reader-feedback-quote");
 if(highlighted){highlighted.classList.remove("changed");highlighted=null}
 if(mark&&el.matches("p,.scene-break")){el.classList.add("changed");highlighted=el}
 el.scrollIntoView({block:"start",behavior:smooth&&!matchMedia("(prefers-reduced-motion: reduce)").matches?"smooth":"auto"});
 return true;
}
function go(id,mark=true){if(!$(id))return;if(targetId()!==id)history.pushState(null,"","#"+encodeURIComponent(id));jump(id,{mark});$("toc-menu").open=false}
function panel(open){$("change-panel").hidden=!open;$("toggle-changes").setAttribute("aria-expanded",String(open));if(open&&release){storage.set("seen",release.revision);$("new-badge").hidden=true}}
$("toggle-changes").addEventListener("click",()=>panel($("change-panel").hidden));
$("close-changes").addEventListener("click",()=>{panel(false);$("toggle-changes").focus()});
document.addEventListener("keydown",e=>{if(e.key==="Escape"){panel(false);$("toc-menu").open=false}});
window.addEventListener("hashchange",()=>{if(ready)jump(targetId(),{mark:true,smooth:false})});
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
  const a=document.createElement("a");a.className="change-item";a.href="#"+entry.target;
  const title=document.createElement("strong");title.textContent=entry.title;
  const p=document.createElement("p");p.textContent=entry.text;
  const jumpLabel=document.createElement("span");jumpLabel.className="jump";
  const valid=!!$(entry.target);jumpLabel.textContent=valid?"Перейти к фрагменту →":"Фрагмент недоступен";
  if(!valid){a.removeAttribute("href");a.setAttribute("aria-disabled","true")}
  else a.addEventListener("click",e=>{e.preventDefault();panel(false);go(entry.target,true)});
  a.append(title,p,jumpLabel);frag.append(a)
 }
 $("change-items").replaceChildren(frag);
 if(unseen&&!targetId())panel(true)
}
function updateProgress(){
 const max=document.documentElement.scrollHeight-innerHeight;
 const percent=max>0?Math.min(100,Math.max(0,Math.round(scrollY/max*100))):0;
 $("progress-fill").style.width=percent+"%";$("progress").setAttribute("aria-valuenow",percent);
 if(!ready||!paragraphs.length||Date.now()-lastSave<450)return;
 const edge=document.querySelector(".toolbar").offsetHeight+30;
 if($("book").getBoundingClientRect().top>edge)return;
 let low=0,high=paragraphs.length-1;
 while(low<high){const mid=Math.floor((low+high)/2);if(paragraphs[mid].getBoundingClientRect().bottom<=edge)low=mid+1;else high=mid}
 const p=paragraphs[low];if(p){storage.set("position",p.id);lastSave=Date.now()}
}
window.addEventListener("scroll",updateProgress,{passive:true});
window.addEventListener("pagehide",()=>{lastSave=0;updateProgress()});
async function init(){
 try{
  const [manifest,data]=await Promise.all([get("chapters.json"),get("changes.json")]);
  const texts=await Promise.all(manifest.map(item=>get(item.file,"text")));
  const frag=document.createDocumentFragment(),nav=document.createDocumentFragment();
  manifest.forEach((item,i)=>{frag.append(chapter(item,texts[i]));const a=document.createElement("a");a.href="#"+item.id;a.textContent=item.title;a.addEventListener("click",e=>{e.preventDefault();go(item.id,false)});nav.append(a)});
  $("book").replaceChildren(frag);$("toc").replaceChildren(nav);ready=true;
  renderChanges(data);
  const position=storage.get("position");
  if(position&&$(position)){$("resume").href="#"+position;$("resume").hidden=false;$("resume").addEventListener("click",e=>{e.preventDefault();go(position,false)})}
  $("start").addEventListener("click",e=>{e.preventDefault();go(manifest[0].id,false)});
  if(targetId()&&!new URLSearchParams(location.search).has("q"))requestAnimationFrame(()=>jump(targetId(),{smooth:false}));
  updateProgress();
  $("book").dataset.revision=data.revision;
  document.dispatchEvent(new CustomEvent("reader:ready"));
 }catch(e){console.error(e);const error=document.createElement("p");error.textContent="Не удалось загрузить книгу. Обновите страницу или откройте её позже.";if(!ready)$("book").replaceChildren(error);$("edition").textContent="Редакция недоступна";$("change-items").textContent="Не удалось загрузить список изменений."}
}
init();

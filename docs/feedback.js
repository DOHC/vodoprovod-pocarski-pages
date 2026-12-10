"use strict";
(() => {
 const byId=id=>document.getElementById(id);
 const book=byId("book"), launch=byId("feedback-button"), dialog=byId("feedback-dialog");
 const comment=byId("feedback-comment"), kind=byId("feedback-kind"), submit=byId("feedback-submit");
 const copy=byId("feedback-copy"), share=byId("feedback-share"), output=byId("feedback-output");
 const issueBase="https://github.com/DOHC/vodoprovod-pocarski-pages/issues/new";
 let active=null, pressed=null, current=null, noticeTimer=null, priorFocus=null;
 function findParagraph(node){
   const el=node&&node.nodeType===1?node:node&&node.parentElement;
   const p=el&&el.closest("#book .chapter p:not(.scene-break)");
   return p&&book.contains(p)?p:null;
 }
 function sectionOf(p){return p&&p.closest(".chapter")}
 function shorten(s,n){return Array.from(s).slice(0,n).join("")}
 function linkFor(chapter,paragraph,needle,root){
   return root+"?book="+encodeURIComponent(book.dataset.bookId||"vodoprovod")+"&ch="+encodeURIComponent(chapter)+"&q="+encodeURIComponent(shorten(needle.trim(),120))+"#"+encodeURIComponent(paragraph);
 }
 function uniqueMatch(items,originalId,needle){
   const matches=items.filter(p=>p.textContent.includes(needle));
   if(matches.length===1)return matches[0];
   if(matches.length>1)return matches.find(p=>p.id===originalId)||null;
   return null;
 }
 function makeBody(data,category,remarks){
   const escapedQuote=data.quote.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
   return [
     "**Тип:** "+category,
     "**Цикл:** "+data.cycleTitle,
     "**Книга:** "+data.bookTitle,
     "**Глава:** "+data.title,
     "**Редакция:** "+data.revision,
     "**Метка:** "+data.id,
     "**Ссылка на фрагмент:** "+data.link,
     "",
     "### Фрагмент",
     escapedQuote.split(/\r?\n/).map(line=>"> "+line).join("\n"),
     "",
     "### Комментарий",
     remarks.trim()
   ].join("\n");
 }
 function issueUrl(title,body){return issueBase+"?title="+encodeURIComponent(title)+"&body="+encodeURIComponent(body)}
 function info(message){
   const n=byId("feedback-notice");n.textContent=message;n.hidden=false;
   clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{n.hidden=true},5500);
 }
 function details(p,quote,needle,selected){
   const section=sectionOf(p);
   if(!section)return null;
   return {id:p.id,chapter:section.id,bookTitle:book.dataset.bookTitle||"Книга",cycleTitle:book.dataset.cycleTitle||"",title:section.dataset.title||section.querySelector("h2")?.textContent||"Глава",quote,selected,revision:book.dataset.revision||"неизвестна",link:linkFor(section.id,p.id,needle,location.origin+location.pathname)};
 }
 function snapshot(){
   const selection=window.getSelection();
   if(!selection||selection.isCollapsed||selection.rangeCount!==1)return null;
   const r=selection.getRangeAt(0);
   if(!book.contains(r.startContainer)||!book.contains(r.endContainer))return null;
   const p=findParagraph(r.startContainer), end=findParagraph(r.endContainer);
   if(!p||!end)return null;
   if(sectionOf(p)!==sectionOf(end))return {error:"Выделите фрагмент в пределах одной главы."};
   const quote=selection.toString().trim();
   if(!quote)return null;
   if(quote.length>12000)return {error:"Выделен слишком большой фрагмент. Пожалуйста, выделите меньше текста."};
   const start=document.createRange();start.selectNodeContents(p);
   try{start.setStart(r.startContainer,r.startOffset);if(p===end)start.setEnd(r.endContainer,r.endOffset)}catch{return null}
   const needle=start.toString().trim()||p.textContent.trim();
   return details(p,quote,needle,true);
 }
 function nearParagraph(){
   const header=document.querySelector(".toolbar");
   const edge=(header?.getBoundingClientRect().bottom||0)+20;
   const all=book.querySelectorAll(".chapter p:not(.scene-break)");
   if(!all.length)return null;
   let lo=0,hi=all.length-1;
   while(lo<hi){const mid=(lo+hi)>>1;if(all[mid].getBoundingClientRect().bottom<=edge)lo=mid+1;else hi=mid}
   const p=all[lo],rect=p.getBoundingClientRect();
   if(rect.bottom<=edge||rect.top>=window.innerHeight)return null;
   return details(p,p.textContent.trim(),p.textContent.trim(),false);
 }
 function selectionChanged(){
   if(dialog.open)return;
   active=snapshot();
   launch.classList.toggle("selected",!!active&&!active.error);
   launch.textContent=active&&!active.error?"✎ Комментировать":"✎ Замечание";
 }
 document.addEventListener("selectionchange",selectionChanged);
 launch.addEventListener("pointerdown",e=>{
   pressed=snapshot()||active;
   // Mouse focus must not destroy the selected text before it is captured.
   if(e.pointerType==="mouse"&&pressed)e.preventDefault();
 });
 launch.addEventListener("pointercancel",()=>{pressed=null});
 function update(){
   const remarks=comment.value.trim(), enabled=!!current&&!!remarks;
   copy.disabled=!enabled;share.disabled=!enabled;
   submit.setAttribute("aria-disabled",String(!enabled));
   if(!current){submit.removeAttribute("href");output.value="";return}
   const title="[Отзыв] "+current.bookTitle+" · "+current.title+" — "+kind.value;
   const body=makeBody(current,kind.value,remarks);
   output.value=body;
   if(!enabled){submit.removeAttribute("href");return}
   const url=issueUrl(title,body);
   if(url.length<=6500){
     submit.href=url;submit.textContent="Открыть отзыв в GitHub ↗";
     byId("feedback-github-note").textContent="Потребуется аккаунт GitHub. После проверки нажмите Create / Submit new issue. Отзыв будет публичным.";
   }else{
     submit.href=issueBase;submit.textContent="Открыть пустую форму GitHub ↗";
     byId("feedback-github-note").textContent="Отзыв слишком длинный для ссылки. Сначала скопируйте готовый отзыв ниже, затем вставьте его в форму GitHub. Отзыв будет публичным; нужен аккаунт.";
   }
 }
 function openFeedback(){
   const selected=snapshot()||pressed||nearParagraph();pressed=null;
   if(selected?.error){info(selected.error);return}
   if(!selected){info("Сначала перейдите к тексту книги и выделите фрагмент.");return}
   if(!current||current.id!==selected.id||current.quote!==selected.quote){
     comment.value="";kind.selectedIndex=0;
   }
   current=selected;
   byId("feedback-chapter").textContent=selected.bookTitle+" · "+selected.title+" · редакция "+selected.revision;
   byId("feedback-mode").textContent=selected.selected?"Выделенный фрагмент":"Абзац на экране (можно закрыть форму и выделить точный фрагмент)";
   byId("feedback-quote").textContent=selected.quote;
   byId("feedback-status").textContent="";
   byId("feedback-preview").open=false;
   priorFocus=document.activeElement;
   update();
   if(typeof dialog.showModal==="function")dialog.showModal();else dialog.setAttribute("open","");
   window.getSelection()?.removeAllRanges();
   active=null;launch.classList.remove("selected");launch.textContent="✎ Замечание";
   // Do not open the mobile keyboard until the reader chooses to type.
   byId("feedback-close").focus({preventScroll:true});
 }
 function closeFeedback(){
   if(typeof dialog.close==="function")dialog.close();else dialog.removeAttribute("open");
 }
 launch.addEventListener("click",openFeedback);
 byId("feedback-close").addEventListener("click",closeFeedback);
 dialog.addEventListener("click",e=>{if(e.target===dialog){const rect=dialog.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)closeFeedback()}});
 dialog.addEventListener("close",()=>{(priorFocus===document.body?launch:priorFocus||launch).focus({preventScroll:true})});
 comment.addEventListener("input",update);kind.addEventListener("change",update);
 submit.addEventListener("click",e=>{
   if(submit.getAttribute("aria-disabled")==="true"){e.preventDefault();return}
   byId("feedback-status").textContent="Открывается форма GitHub. Отзыв появится в списке только после подтверждения на GitHub.";
   closeFeedback();
 });
 copy.addEventListener("click",async()=>{
   if(copy.disabled)return;
   try{
     if(!navigator.clipboard?.writeText)throw Error("clipboard");
     await navigator.clipboard.writeText(output.value);
     byId("feedback-status").textContent="Отзыв скопирован. Вставьте его в чат или письмо и отправьте редактору.";
   }catch{
     byId("feedback-preview").open=true;output.focus();output.select();
     let copied=false;try{copied=document.execCommand("copy")}catch{}
     byId("feedback-status").textContent=copied?"Отзыв скопирован.":"Выделен готовый отзыв. Скопируйте его обычным способом.";
   }
 });
 if(typeof navigator.share==="function"){
   share.hidden=false;
   share.addEventListener("click",async()=>{
     if(share.disabled)return;
     try{await navigator.share({title:"Замечание к книге",text:output.value});byId("feedback-status").textContent="Отзыв передан выбранному приложению. Проверьте отправку в нём."}
     catch(e){if(e.name!=="AbortError")byId("feedback-status").textContent="Не удалось открыть меню отправки. Скопируйте отзыв вручную."}
   });
 }
 function followQuote(){
   const params=new URLSearchParams(location.search), needle=params.get("q"), ch=params.get("ch");
   if(!needle||!ch||needle.length>240)return;
   const section=byId(ch);if(!section||!section.matches("#book .chapter"))return;
   let original="";try{original=decodeURIComponent(location.hash.slice(1))}catch{}
   const candidates=Array.from(section.querySelectorAll("p:not(.scene-break)"));
   let p=uniqueMatch(candidates,original,needle);
   if(!p&&ch==="chapter-08"){
     const moved=byId("chapter-08-1996");
     if(moved)p=uniqueMatch(Array.from(moved.querySelectorAll("p:not(.scene-break)")),original,needle);
   }
   if(!p){
     window.jump?.(ch,{mark:false,smooth:false});
     info("Цитата могла измениться после редактуры или встретиться несколько раз. Открыта исходная глава.");
     return;
   }
   window.jump?.(p.id,{mark:true,smooth:false});
   try{
     if(window.CSS&&CSS.highlights&&typeof Highlight==="function"&&p.firstChild?.nodeType===3){
       const start=p.textContent.indexOf(needle),range=document.createRange();
       range.setStart(p.firstChild,start);range.setEnd(p.firstChild,start+needle.length);
       CSS.highlights.set("reader-feedback-quote",new Highlight(range));
     }
   }catch{}
 }
 function onReady(){launch.disabled=false;requestAnimationFrame(followQuote)}
 if(book.dataset.revision)onReady();else document.addEventListener("reader:ready",onReady,{once:true});
})();

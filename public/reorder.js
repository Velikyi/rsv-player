// Pointer-based sorting keeps the whole cue floating while its placeholder shifts.
window.makeCueSortable=function(grip,shell,{id,onStart,onFinish,onDrop}){
 let drag;
 grip.draggable=false;
 grip.addEventListener('pointerdown',event=>{
  if(grip.disabled||event.button!==0)return;
  event.preventDefault();event.stopPropagation();
  const list=shell.parentElement,rect=shell.getBoundingClientRect(),next=shell.nextSibling;
  const placeholder=document.createElement('div');placeholder.className='cue-placeholder';placeholder.style.height=`${rect.height}px`;
  list.replaceChild(placeholder,shell);document.body.append(shell);
  shell.classList.add('cue-floating');Object.assign(shell.style,{position:'fixed',left:`${rect.left}px`,top:`${rect.top}px`,width:`${rect.width}px`,margin:'0'});
  drag={list,placeholder,next,startY:event.clientY,top:rect.top,y:event.clientY,pointer:event.pointerId,originalIndex:[...list.children].indexOf(placeholder)};
  window.addEventListener('keydown',cancelKey,true);window.addEventListener('blur',cancelBlur);
  document.body.classList.add('sorting-cues');grip.setPointerCapture(event.pointerId);onStart();
  const tick=()=>{
   if(!drag)return;
   const scrollSurface=document.body.classList.contains('integrated-controller')?document.getElementById('controllerLayout'):window;if(drag.y<70)scrollSurface.scrollBy(0,-10);else if(drag.y>innerHeight-70)scrollSurface.scrollBy(0,10);
   position();drag.raf=requestAnimationFrame(tick);
  };drag.raf=requestAnimationFrame(tick);
 });
 function position(){
  if(!drag)return;
  shell.style.transform=`translateY(${drag.y-drag.startY}px) scale(1.015)`;
  const {list,placeholder}=drag,others=[...list.children].filter(n=>n!==placeholder);
  const listTop=list.getBoundingClientRect().top;
  const target=others.find(n=>drag.y<listTop+n.offsetTop+n.offsetHeight/2);
  if(placeholder.nextSibling===target||(!target&&!placeholder.nextSibling))return;
  const before=new Map(others.map(n=>[n,n.getBoundingClientRect().top]));
  list.insertBefore(placeholder,target||null);
  for(const n of others){const delta=before.get(n)-n.getBoundingClientRect().top;if(delta)n.animate([{transform:`translateY(${delta}px)`},{transform:'translateY(0)'}],{duration:160,easing:'ease-out'});}
 }
 grip.addEventListener('pointermove',event=>{if(drag){drag.y=event.clientY;position();}});
 function finish(cancel=false){
  if(!drag)return;
  const d=drag;drag=null;window.removeEventListener('keydown',cancelKey,true);window.removeEventListener('blur',cancelBlur);cancelAnimationFrame(d.raf);
  if(cancel)d.list.insertBefore(d.placeholder,d.next?.parentElement===d.list?d.next:null);
  const index=[...d.list.children].indexOf(d.placeholder);
  d.list.replaceChild(shell,d.placeholder);shell.classList.remove('cue-floating');shell.removeAttribute('style');document.body.classList.remove('sorting-cues');
  if(grip.hasPointerCapture(d.pointer))grip.releasePointerCapture(d.pointer);
  onFinish();
  if(!cancel&&index!==d.originalIndex){const next=shell.nextElementSibling,previous=shell.previousElementSibling;onDrop(next?{beforeId:next.dataset.cueId}:{afterId:previous.dataset.cueId});}
 }
 grip.addEventListener('pointerup',()=>finish());grip.addEventListener('pointercancel',()=>finish(true));grip.addEventListener('lostpointercapture',()=>finish(true));
 function cancelKey(event){if(drag&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();finish(true);}}
 function cancelBlur(){finish(true);}
};

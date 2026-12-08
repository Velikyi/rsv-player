// Familiar HTML template lifecycle. This adapter passes JSON text to update().
let playoutKeyboard=false,playGeneration=0;
// Custom timeline engines can call this at their hold point.
window.htmlPlayerReady=()=>parent.postMessage({type:'html-player-template-ready'},'*');
async function playToHold(){
 const token=++playGeneration;
 try{
  await window.play?.();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const finite=document.getAnimations().filter(animation=>Number.isFinite(animation.effect?.getComputedTiming().endTime));
  await Promise.all(finite.map(animation=>animation.finished));
  if(token===playGeneration&&!window.htmlPlayerManualReady)window.htmlPlayerReady();
 }catch(error){if(token===playGeneration)console.warn('Template play did not reach hold',error);}
}

addEventListener('keydown',event=>{if(playoutKeyboard&&(event.code==='Space'||event.key===' ')){event.preventDefault();event.stopImmediatePropagation();if(!event.repeat)parent.postMessage({type:'html-player-template-space'},'*');}},true);
addEventListener('keyup',event=>{if(playoutKeyboard&&(event.code==='Space'||event.key===' ')){event.preventDefault();event.stopImmediatePropagation();}},true);
const superFontSizes=new WeakMap();
function applySuperSizing(data){
 const sizes=data?._superSizing;if(!sizes)return;
 const overall=(sizes.superSize??100)/100;
 const pair=document.querySelectorAll('.side');
 const roots=pair.length?[...pair].map(host=>host.shadowRoot):[document];
 for(const root of roots){if(!root)continue;const layout=root.querySelector('[data-layout]')?.dataset.layout||document.body.dataset.layout;
 const rows=layout==='title-name'?['title','name']:['name','title'];
 rows.forEach((id,index)=>{const node=root.querySelector('#'+id);if(!node)return;if(!superFontSizes.has(node))superFontSizes.set(node,parseFloat(getComputedStyle(node).fontSize));const preferred=superFontSizes.get(node)*(sizes[index?'line2Size':'line1Size']??100)/100;node.style.fontSize=preferred+'px';if(index===1)node.dataset.preferredLineSize=preferred;});}
 if(pair.length){pair.forEach((host,index)=>{host.style.transformOrigin=`${index?1780:140}px 974px`;host.style.transform=`scale(${overall})`;});}
 else{Object.assign(document.body.style,{width:'1920px',height:'1080px',transformOrigin:'140px 974px',transform:`scale(${overall})`});}
}
addEventListener('message',event=>{
 if(event.source!==parent||event.data?.type!=='html-player')return;
 const {method,data,requestId}=event.data;
 if(method==='prepare'){
  (async()=>{
   applySuperSizing(data);window.update?.(JSON.stringify(data));
   await document.fonts.ready;
   await Promise.all([...document.images].map(image=>image.decode?.().catch(()=>{})));
   // Font promises can resolve before layout has been committed.
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   parent.postMessage({type:'html-player-template-prepared',requestId},'*');
  })().catch(error=>console.warn('Template preparation failed',error));
  return;
 }
 if(method==='update'||method==='preview')applySuperSizing(data);
 if(method==='preview'){
  playoutKeyboard=false;
  if(typeof window.update==='function')window.update(JSON.stringify(data));
  // Templates with JavaScript timelines can expose preview() to seek their hold point.
  if(typeof window.preview==='function')window.preview(JSON.stringify(data));
  else {
   if(typeof window.play==='function')window.play();
   requestAnimationFrame(()=>requestAnimationFrame(()=>{
    for(const animation of document.getAnimations()){
     const timing=animation.effect?.getComputedTiming();
     if(Number.isFinite(timing?.endTime)){try{animation.finish();}catch{}}
     else{animation.currentTime=1000;animation.pause();}
    }
   }));
  }
  return;
 }
 if(!['play','stop','update','next'].includes(method))return;
 if(method==='play'){playoutKeyboard=true;playToHold();return;}
 if(method==='stop')++playGeneration;
 if(method==='stop')parent.postMessage({type:'html-player-template-stopping',durationMs:window.htmlPlayerStopDuration||600},'*');
 if(typeof window[method]==='function')window[method](method==='update'?JSON.stringify(data):undefined);
});

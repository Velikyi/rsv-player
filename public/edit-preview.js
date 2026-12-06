const stage=document.getElementById('stage');let frame,template,latest,previewMethod='preview',loaded=false;
function scale(){stage.style.transform=`scale(${Math.min(innerWidth/1920,innerHeight/1080)})`;}
addEventListener('resize',scale);scale();
function mount(){loaded=false;frame=document.createElement('iframe');frame.sandbox=template.startsWith('/media-player/preview.html')?'allow-scripts allow-same-origin':'allow-scripts';frame.src=template;frame.title=latest.name;frame.onload=()=>{loaded=true;update();};stage.replaceChildren(frame);}
function update(){if(!frame||!latest||!loaded)return;frame.contentWindow.postMessage({type:'html-player',method:'update',data:latest.data},'*');frame.contentWindow.postMessage({type:'html-player',method:previewMethod,data:latest.data},'*');}
addEventListener('message',event=>{
 if(event.source!==parent)return;
 if(event.data?.type==='html-player-preview-control'&&['play','stop'].includes(event.data.method)){previewMethod=event.data.method;if(previewMethod==='play'&&latest)mount();else update();return;}
 if(event.data?.type!=='html-player-edit-preview')return;
 const next=event.data.cue;if(JSON.stringify(next)===JSON.stringify(latest))return;latest=next;previewMethod='preview';
 if(!latest){stage.replaceChildren();frame=undefined;template=undefined;loaded=false;return;}
 if(template!==latest.template){template=latest.template;mount();}else update();
});
parent.postMessage({type:'html-player-edit-preview-ready'},location.origin);

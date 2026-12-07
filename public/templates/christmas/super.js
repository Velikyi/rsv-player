window.createChristmasSuper=function(root,options={}){
const api={};let outputScale=1;
const $=id=>root.querySelector('#'+id),graphic=$('graphic'),layout=options.layout||root.dataset.layout;
const templateQuery=new URLSearchParams(location.search),safeWidth=Math.min(1120,Math.max(200,options.maxWidth||Number(templateQuery.get('width'))||1120)),mirrorText=options.mirrorText||templateQuery.has('mirrorText');
function textValue(node,value){if(!mirrorText){node.textContent=value;return;}const span=document.createElement('span');span.textContent=value;span.style.display='block';span.style.transform='scaleX(-1)';node.replaceChildren(span);}let generation=0,live=false,animations=[];
const star='<svg viewBox="0 0 20 20" width="100%" height="100%" fill="currentColor"><path d="M10 0 12 8 20 10 12 12 10 20 8 12 0 10 8 8Z"/></svg>';
$('anchor').innerHTML=star;
$('concert').hidden=true;const copy=document.createElement('div');copy.id='copy';graphic.insertBefore(copy,$('name'));for(const node of layout==='title-name'?[$('title'),$('name')]:[$('name'),$('title')])copy.append(node);copy.append($('rule'));
const backdrop=document.createElement('div');backdrop.id='backdrop';root.insertBefore(backdrop,graphic);
for(const id of ['name','title']){const shadow=document.createElement('div');shadow.className='row-shadow';shadow.dataset.row=id;backdrop.append(shadow);}
const ambient=document.createElement('div');ambient.id='ambient';$('rule').append(ambient);const glow=document.createElement('span');glow.className='ambient-glow';ambient.append(glow);
for(let i=0;i<56;i++){const particle=document.createElement('span');particle.className='dust';particle.style.left=`${80+i*135}px`;particle.style.top=`${12+(i%3)*9}px`;const size=6+(i%5)*1.5;particle.style.width=`${size}px`;particle.style.height=`${size}px`;ambient.append(particle);}
for(let i=0;i<20;i++){const node=document.createElement('span');node.className='glint';node.innerHTML=star;const size=[5,8,4,10,6][i%5];Object.assign(node.style,{left:`40+i*82}px`,top:`${[40,85,63,24,108][i%5]}px`,width:`${size}px`,height:`${size}px`});$('effects').append(node);}
function cancel(){for(const a of animations)a.cancel();animations=[];}
function animate(node,frames,options){const a=node.animate(frames,{fill:'both',...options});animations.push(a);return a;}
function fit(){
 const primary=$('name'),secondaryStyle=getComputedStyle($('title'));
 // Lift the complete one-line composition to the two-line text center.
 const single=layout==='name'||(layout==='name-title'&&$('title').hidden);
 const spacing=single?(parseFloat(secondaryStyle.lineHeight)+parseFloat(secondaryStyle.marginTop))/2:0;
 primary.style.paddingTop=primary.style.paddingBottom='0px';
 graphic.style.bottom=(106+spacing)+'px';
 const line1=$(layout==='title-name'?'title':'name');
 const line2Width=Math.min(safeWidth,Math.max(360,Math.min(safeWidth,line1.scrollWidth)*1.15));
 let longest=0;for(const node of root.querySelectorAll('.text')){node.style.transform='';const secondary=node.id===(layout==='title-name'?'name':'title');
 if(secondary){const preferred=Number(node.dataset.preferredLineSize)||Number(node.dataset.defaultLineSize)||parseFloat(getComputedStyle(node).fontSize);node.dataset.defaultLineSize=preferred;node.style.fontSize=preferred+'px';const natural=node.scrollWidth;if(natural>line2Width){let low=0,high=preferred;for(let i=0;i<14;i++){const size=(low+high)/2;node.style.fontSize=size+'px';if(node.scrollWidth<=line2Width)low=size;else high=size;}node.style.fontSize=low+'px';}}
 const width=node.scrollWidth;if(!secondary&&width>safeWidth)node.style.transform=`scaleX(${safeWidth/width})`;if(!node.hidden)longest=Math.max(longest,(node.getBoundingClientRect().width/outputScale));}const width=Math.max(120,longest+36);copy.style.width=`${width}px`;backdrop.style.width=`${width+560}px`;backdrop.style.height=`${copy.offsetHeight+200}px`;backdrop.style.top=`${graphic.offsetTop-100}px`;for(const shadow of backdrop.children){
 const row=$(shadow.dataset.row);shadow.hidden=row.hidden;if(row.hidden)continue;
 const style=getComputedStyle(row),context=document.createElement('canvas').getContext('2d');
 context.font=`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;context.letterSpacing=style.letterSpacing;
 const metrics=context.measureText(row.textContent),scale=(row.getBoundingClientRect().width/outputScale)/row.offsetWidth;
 const inkLeft=-metrics.actualBoundingBoxLeft*scale,inkWidth=(metrics.actualBoundingBoxLeft+metrics.actualBoundingBoxRight)*scale;
 const inkHeight=metrics.actualBoundingBoxAscent+metrics.actualBoundingBoxDescent;
 const leading=(parseFloat(style.lineHeight)-parseFloat(style.fontSize))/2;
 const baseline=row.offsetTop+(parseFloat(style.paddingTop)||0)+leading+(metrics.fontBoundingBoxAscent??parseFloat(style.fontSize)*.8);
 shadow.style.left=`${280+inkLeft-200}px`;
 shadow.style.top=`${100+baseline-metrics.actualBoundingBoxAscent-80}px`;
 shadow.style.width=`${inkWidth+400}px`;shadow.style.height=`${inkHeight+160}px`;
}$('rule').style.width=`${Math.min(190,Math.max(90,longest*.32))}px`;root.querySelectorAll('#ambient .dust').forEach((node,i)=>node.style.left=`${12+((i*.6180339)%1)*(width-32)}px`);root.querySelectorAll('.glint').forEach((node,i)=>node.style.left=`${25+i*width/20}px`);}
api.update=raw=>{const data=JSON.parse(raw||'{}');outputScale=(data._superSizing?.superSize??100)/100;textValue($('name'),(layout==='title-name'?data.line2:data.line1)??data.name??(layout==='title-name'?data.F2:data.F1)??data.text??'Petter Rong');textValue($('title'),(layout==='title-name'?data.line1:data.line2)??data.title??(layout==='title-name'?data.F1:data.F2)??'');$('concert').hidden=true;$('title').hidden=layout==='name'||!$('title').textContent;fit();document.fonts.ready.then(fit);};
api.htmlPlayerManualReady=true;
api.play=async()=>{live=true;const token=++generation;cancel();root.querySelectorAll('.stop-dust').forEach(n=>n.remove());graphic.style.maskImage='none';$('flare').style.visibility='';graphic.style.opacity='0';await document.fonts.ready;if(token!==generation||!live)return;fit();graphic.style.opacity='1';backdrop.style.opacity='1';
 animate(graphic,[{opacity:0},{opacity:1}],{duration:280});
 const width=copy.offsetWidth;
 // Intro timing. Original speed: 896ms orbit, 1904ms flight, text reveal 1261–2762ms, ready 3250ms.
 // Faster opening and reveal: the flight and text sweep are both ~21% quicker, kept in sync.
 const intro={orbit:500,flight:1500,revealStart:780,revealSpan:1180,revealTail:488};
 const duration=intro.orbit+intro.flight;
 const revealTotal=intro.revealStart+intro.revealSpan+intro.revealTail;
 const oldReveal={start:1261,end:2762,duration:3250};
 const orbit=intro.orbit/duration;
 copy.style.maskImage='linear-gradient(90deg,#000 calc(var(--reveal) - 116px),rgba(0,0,0,.85) calc(var(--reveal) - 71px),rgba(0,0,0,.4) calc(var(--reveal) - 6px),transparent calc(var(--reveal) + 64px))';copy.style.maskSize='calc(100% + 128px) calc(100% + 128px)';copy.style.maskPosition='-64px -64px';copy.style.maskClip='no-clip';copy.style.maskRepeat='no-repeat';
 const revealFrames=[];
 for(let i=0;i<=100;i++){
  const t=i/100,eased=t*t*(2-t),u=Math.max(0,(eased-.32)/.68);
  const oldTime=t*.85*oldReveal.duration;
  const time=oldTime<=oldReveal.start?oldTime*(intro.revealStart/oldReveal.start):intro.revealStart+(oldTime-oldReveal.start)*(intro.revealSpan/(oldReveal.end-oldReveal.start));
  revealFrames.push({offset:Math.min(1,time/revealTotal),'--reveal':`${u*(width+28)}px`,opacity:Math.min(1,u*2.8)});
 }
 revealFrames.push({offset:1,'--reveal':`${width+200}px`,opacity:1});
 const reveal=animate(copy,revealFrames,{duration:revealTotal,easing:'linear'});
 reveal.finished.then(()=>{if(token===generation&&live)(options.onReady||window.htmlPlayerReady)?.();}).catch(()=>{});
 backdrop.style.maskImage='linear-gradient(90deg,#000 calc(var(--reveal) - 220px),rgba(0,0,0,.75) calc(var(--reveal) - 70px),rgba(0,0,0,.3) calc(var(--reveal) + 130px),transparent calc(var(--reveal) + 330px))';
 backdrop.style.maskSize='100% 100%';backdrop.style.maskPosition='0 0';backdrop.style.maskRepeat='no-repeat';
 const shadowReveal=revealFrames.map(frame=>({...frame}));shadowReveal[shadowReveal.length-1]['--reveal']=`${width+560}px`;
 animate(backdrop,shadowReveal,{duration:revealTotal,easing:'linear'});
 $('rule').style.opacity='1';
 function flight(t){if(t>1){const tail=t-1,travel=.4*(1-Math.exp(-tail/.4));return{x:width+28+travel*(width-4)/.68,y:43+(28*Math.PI/.68)*.12*(1-Math.exp(-tail/.12))};}if(t<orbit){const angle=t/orbit*Math.PI*2;return {x:32+38*Math.sin(angle),y:38+28*Math.cos(angle)};}const u=(t-orbit)/(1-orbit);return{x:32+(width+28-32)*u,y:66-23*(u*u*(3-2*u))+Math.sin(u*Math.PI*2)*14};}
 const starDuration=duration+650;
 // Bake the flight easing into positions, then carry its motion through the fade.
 const flightFrames=[];
 for(let i=0;i<=100;i++){const t=i/100,elapsed=t*starDuration,progress=elapsed/duration,eased=progress<1?progress*progress*(2-progress):progress,p=flight(eased);flightFrames.push({offset:t,transform:`translate(${p.x}px,${p.y}px) scale(${1+Math.sin(progress*28)*.07})`});}
 animate($('flare'),flightFrames,{duration:starDuration,easing:'linear'});
 animate($('flare'),[{opacity:0},{opacity:1,offset:140/starDuration},{opacity:1,offset:(duration-850)/starDuration},{opacity:.65,offset:(duration-200)/starDuration},{opacity:.2,offset:(duration+180)/starDuration},{opacity:0,offset:(duration+460)/starDuration},{opacity:0}],{duration:starDuration,easing:'linear'});

 const linger=1600,total=duration+linger;
 root.querySelectorAll('.glint').forEach((node,index)=>{node.style.left='0px';node.style.top='0px';const trail=[];for(let i=0;i<=120;i++){const t=i/120,elapsed=t*total/duration,lag=.025*(index+1),progress=Math.max(0,Math.min(1,elapsed-lag)),eased=progress*progress*(2-progress),p=flight(eased),age=Math.max(0,elapsed-1),decay=Math.max(0,1-age/(linger/duration));trail.push({offset:t,transform:`translate(${p.x+Math.sin(index*3)*15+age*9}px,${p.y+Math.cos(index*2)*24-age*12}px) scale(${.65+Math.sin(elapsed*25+index)*.15})`,opacity:elapsed<.08?0:(.42+Math.sin(elapsed*22+index)*.12)*decay});}animate(node,trail,{duration:total,easing:'linear'});});

 animate(glow,[{opacity:0,transform:'translateX(0)'},{opacity:.8,offset:.22},{opacity:.25,offset:.65},{opacity:0,transform:`translateX(${Math.max(120,copy.offsetWidth-100)}px)`}],{duration:8500,delay:0,iterations:Infinity,easing:'ease-in-out'});
 root.querySelectorAll('#ambient .dust').forEach((node,i)=>{const rise=65+(i%7)*13,drift=(i%2?1:-1)*(14+(i%4)*7),peak=.46+(i%4)*.075;animate(node,[{opacity:0,transform:'translate(0,5px) scale(.65)'},{opacity:peak*.65,transform:`translate(${drift*.2}px,${-rise*.2}px) scale(.9)`,offset:.25},{opacity:peak,transform:`translate(${drift*.6}px,${-rise*.55}px) scale(1)`,offset:.55},{opacity:peak*.35,transform:`translate(${drift*.85}px,${-rise*.8}px) scale(.85)`,offset:.8},{opacity:0,transform:`translate(${drift}px,${-rise}px) scale(.55)`}],{duration:8000+(i%8)*650,delay:0,iterations:Infinity,easing:'linear'}).currentTime=((i%28)*719+(i>=28?(8000+(i%8)*650)/2:0))%(8000+(i%8)*650);});

};
api.htmlPlayerStopDuration=2300;
api.stop=()=>{live=false;const token=++generation,opacity=Number(getComputedStyle(graphic).opacity),width=copy.offsetWidth,height=graphic.offsetHeight,duration=2100;
 const shadowOpacity=Number(getComputedStyle(backdrop).opacity);
 backdrop.style.maskImage='linear-gradient(90deg,transparent calc(var(--erase) - 320px),rgba(0,0,0,.12) calc(var(--erase) - 150px),rgba(0,0,0,.4) calc(var(--erase) + 60px),rgba(0,0,0,.78) calc(var(--erase) + 240px),#000 calc(var(--erase) + 380px))';
 animate(backdrop,[{'--erase':'-450px',opacity:shadowOpacity},{'--erase':`${width*.55}px`,opacity:shadowOpacity*.86,offset:.55},{'--erase':`${width+720}px`,opacity:0}],{duration,easing:'cubic-bezier(.4,0,.3,1)'});
 // A broad dissolving edge moves slowly, with only a faint trace of dust.
 graphic.style.maskImage='linear-gradient(90deg,transparent calc(var(--erase) - 20px),rgba(0,0,0,.12) calc(var(--erase) + 80px),rgba(0,0,0,.4) calc(var(--erase) + 190px),rgba(0,0,0,.78) calc(var(--erase) + 305px),#000 calc(var(--erase) + 400px))';
 graphic.style.maskSize='calc(100% + 800px) calc(100% + 300px)';graphic.style.maskPosition='-400px -100px';graphic.style.maskClip='no-clip';graphic.style.maskRepeat='no-repeat';
 const dust=document.createElement('div');dust.className='stop-dust';Object.assign(dust.style,{left:'140px',top:`${graphic.offsetTop}px`,height:`${height}px`,opacity});root.append(dust);
 // Irregular, softly twinkling dust follows the dissolve without repeated rows.
 const random=(index,salt)=>{const value=Math.sin(index*127.1+salt*311.7)*43758.5453;return value-Math.floor(value);};
 for(let i=0;i<48;i++){
  const isStar=random(i,1)>.7,node=document.createElement('span');node.className=isStar?'glint':'dust stop-speck';if(isStar)node.innerHTML=star;
  const size=isStar?2.5+Math.pow(random(i,2),2)*9:1.5+random(i,2)*5;
  Object.assign(node.style,{left:'0px',top:'0px',width:`${size}px`,height:`${size}px`});dust.append(node);
  const trail=[],lag=random(i,3)*.23,spread=-110+random(i,4)*150;
  const baseY=8+random(i,5)*Math.max(20,height-85),arc=7+random(i,6)*24;
  const phase=random(i,7)*Math.PI*2,frequency=.65+random(i,8)*.8;
  const peak=.18+Math.pow(random(i,9),1.4)*.65,rotation=-30+random(i,10)*60;
  const fadeLength=.17+random(i,11)*.2;
  for(let j=0;j<=100;j++){
   const t=j/100,u=Math.max(0,Math.min(1,(t-lag)/(1-lag))),smooth=u*u*(3-2*u);
   const x=-65+(width+210)*smooth+spread;
   const y=baseY+Math.sin(u*Math.PI*frequency+phase)*arc-u*(5+random(i,12)*15);
   const fadeIn=Math.min(1,Math.max(0,(t-lag)/(.07+random(i,13)*.12))),fadeOut=Math.min(1,Math.max(0,(1-t)/fadeLength));
   const shimmer=.75+.25*Math.sin(u*Math.PI*(1+random(i,14))+phase);
   trail.push({offset:t,transform:`translate(${x}px,${y}px) rotate(${rotation}deg) scale(${.6+Math.sin(u*Math.PI)*.25})`,opacity:peak*fadeIn*fadeOut*shimmer});
  }
  animate(node,trail,{duration,easing:'linear'});
 }

 const out=animate(graphic,[{'--erase':'-30px',opacity},{'--erase':`${width*.55}px`,opacity:opacity*.86,offset:.55},{'--erase':`${width+440}px`,opacity:0}],{duration,easing:'cubic-bezier(.4,0,.3,1)'});
 out.finished.then(()=>{if(token!==generation)return;cancel();dust.remove();backdrop.style.opacity='0';graphic.style.opacity='0';graphic.style.filter='';graphic.style.maskImage='none';}).catch(()=>{});
};
api.preview=raw=>{live=false;++generation;cancel();root.querySelectorAll('.stop-dust').forEach(n=>n.remove());graphic.style.maskImage='none';$('flare').style.visibility='';copy.style.maskImage='none';api.update(raw);backdrop.style.maskImage='none';backdrop.style.opacity='1';graphic.style.opacity='1';graphic.style.transform='';};
api.update('{}');

return api;
};
if(document.body.querySelector('#graphic'))Object.assign(window,window.createChristmasSuper(document.body));

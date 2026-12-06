const $=id=>document.getElementById(id),graphic=$('graphic'),layout=document.body.dataset.layout;let generation=0,live=false,animations=[];
const star='<svg viewBox="0 0 20 20" width="100%" height="100%" fill="currentColor"><path d="M10 0 12 8 20 10 12 12 10 20 8 12 0 10 8 8Z"/></svg>';
$('anchor').innerHTML=star;
$('concert').hidden=true;const copy=document.createElement('div');copy.id='copy';graphic.insertBefore(copy,$('name'));for(const node of layout==='title-name'?[$('title'),$('name')]:[$('name'),$('title')])copy.append(node);
const ambient=document.createElement('div');ambient.id='ambient';$('rule').append(ambient);const glow=document.createElement('span');glow.className='ambient-glow';ambient.append(glow);
for(let i=0;i<12;i++){const particle=document.createElement('span');particle.className='dust';particle.style.left=`${80+i*135}px`;particle.style.top=`${12+(i%3)*9}px`;ambient.append(particle);}
for(let i=0;i<10;i++){const node=document.createElement('span');node.className='glint';node.innerHTML=star;const size=[7,10,6,12,8][i%5];Object.assign(node.style,{left:`40+i*82}px`,top:`${[40,85,63,24,108][i%5]}px`,width:`${size}px`,height:`${size}px`});$('effects').append(node);}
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
 const line2Width=Math.min(1120,Math.max(360,Math.min(1120,line1.scrollWidth)*1.15));
 let longest=0;for(const node of document.querySelectorAll('.text')){node.style.transform='';const secondary=node.id===(layout==='title-name'?'name':'title');
 if(secondary){const preferred=Number(node.dataset.preferredLineSize)||Number(node.dataset.defaultLineSize)||parseFloat(getComputedStyle(node).fontSize);node.dataset.defaultLineSize=preferred;node.style.fontSize=preferred+'px';const natural=node.scrollWidth;if(natural>line2Width){let low=0,high=preferred;for(let i=0;i<14;i++){const size=(low+high)/2;node.style.fontSize=size+'px';if(node.scrollWidth<=line2Width)low=size;else high=size;}node.style.fontSize=low+'px';}}
 const width=node.scrollWidth;if(!secondary&&width>1120)node.style.transform=`scaleX(${1120/width})`;if(!node.hidden)longest=Math.max(longest,node.getBoundingClientRect().width);}const width=Math.max(120,longest+36);copy.style.width=`${width}px`;$('rule').style.width=`${Math.min(190,Math.max(90,longest*.32))}px`;document.querySelectorAll('.dust').forEach((node,i)=>node.style.left=`${12+i*(width-24)/12}px`);document.querySelectorAll('.glint').forEach((node,i)=>node.style.left=`${25+i*width/10}px`);}
window.update=raw=>{const data=JSON.parse(raw||'{}');$('name').textContent=(layout==='title-name'?data.line2:data.line1)??data.name??(layout==='title-name'?data.F2:data.F1)??data.text??'Petter Rong';$('title').textContent=(layout==='title-name'?data.line1:data.line2)??data.title??(layout==='title-name'?data.F1:data.F2)??'';$('concert').hidden=true;$('title').hidden=layout==='name'||!$('title').textContent;fit();document.fonts.ready.then(fit);};
window.play=async()=>{live=true;const token=++generation;cancel();graphic.style.opacity='0';await document.fonts.ready;if(token!==generation||!live)return;fit();graphic.style.opacity='1';
 animate(graphic,[{opacity:0},{opacity:1}],{duration:280});
 const width=copy.offsetWidth;
 animate(copy,[{clipPath:'inset(-24px 100% -24px -24px)'},{clipPath:'inset(-24px -24px -24px -24px)'}],{duration:1400,easing:'cubic-bezier(.35,0,.25,1)'});
 animate($('rule'),[{opacity:0},{opacity:1}],{duration:700,delay:350});
 animate($('flare'),[{opacity:0,transform:'translateX(-20px)'},{opacity:1,offset:.12},{opacity:.9,offset:.75},{opacity:0,transform:`translateX(${copy.offsetWidth+28}px)`}],{duration:1400,easing:'cubic-bezier(.35,0,.25,1)'});
 document.querySelectorAll('.glint').forEach((node,i)=>animate(node,[{opacity:0,transform:'scale(.5)'},{opacity:.95,transform:'scale(1)',offset:.35},{opacity:0,transform:'scale(.7)'}],{duration:750,delay:120+i*95,easing:'ease-in-out'}));
 animate(glow,[{opacity:0,transform:'translateX(0)'},{opacity:.8,offset:.22},{opacity:.25,offset:.65},{opacity:0,transform:`translateX(${Math.max(120,copy.offsetWidth-100)}px)`}],{duration:8500,delay:1100,iterations:Infinity,easing:'ease-in-out'});
 document.querySelectorAll('.dust').forEach((node,i)=>animate(node,[{opacity:.08,transform:'translate(0,4px)'},{opacity:.6,offset:.35},{opacity:.32,offset:.7},{opacity:.08,transform:'translate(22px,-18px)'}],{duration:7000+i*530,delay:850+(i%4)*300,iterations:Infinity,easing:'ease-in-out'}));

};
window.stop=()=>{live=false;const token=++generation,opacity=getComputedStyle(graphic).opacity;const out=animate(graphic,[{opacity,transform:'translateY(0)'},{opacity:0,transform:'translateY(2px)'}],{duration:420,easing:'ease-in-out'});out.finished.then(()=>{if(token!==generation)return;cancel();graphic.style.opacity='0';graphic.style.transform='';}).catch(()=>{});};
window.preview=raw=>{live=false;++generation;cancel();copy.style.maskImage='none';update(raw);graphic.style.opacity='1';graphic.style.transform='';};
update('{}');

const integratedController=new URLSearchParams(location.search).get('layout')==='integrated';
const controllerPane=new URLSearchParams(location.search).get('pane');
let controllerRundownId;
function controllerState(source){
 if(!controllerPane)return source;
 const project=source.projects.find(p=>p.id===source.projectId),rundown=project.rundowns.find(r=>r.id===source.rundownId);
 controllerRundownId=rundown.id;const sponsor=controllerPane==='sponsor'&&!rundown.unified,cues=sponsor?rundown.sponsorCues||[]:rundown.cues;
 const saved=sponsor?rundown.sponsorSelectedId:rundown.selectedId||source.selectedId;
 const playable=cues.filter(c=>c.kind!=='group'&&!c.floated),selectedId=cues.some(c=>c.kind!=='group'&&c.id===saved)?saved:playable[0]?.id||null,index=cues.findIndex(c=>c.id===selectedId);
 return{...source,rundown:cues,selectedId,previousId:cues.slice(0,index).reverse().find(c=>c.kind!=='group'&&!c.floated)?.id||null,nextId:cues.slice(index+1).find(c=>c.kind!=='group'&&!c.floated)?.id||null};
}
function renderControllerPicker(){
 if(!controllerPane||integratedController)return;document.getElementById('paneTitle').textContent='RUNDOWN';
 const project=state.projects.find(p=>p.id===state.projectId);document.getElementById('paneRundownName').textContent=project.rundowns.find(r=>r.id===state.rundownId).name;
}
if(controllerPane)document.body.classList.add('embedded-controller',`pane-${controllerPane}`);
if(controllerPane&&!integratedController){const bar=document.createElement('div');bar.className='pane-rundown-picker';bar.innerHTML='<strong id="paneTitle"></strong><span id="paneRundownName"></span>';document.body.prepend(bar);}

if(integratedController){
 document.body.classList.add('integrated-controller');document.getElementById('preview').src='about:blank';
 document.getElementById('rundownPane').append(document.getElementById('message'));
 const transport=document.querySelector('.transport'),menu=document.querySelector('.control-menu'),modes=menu.querySelector('.modes'),cog=document.createElement('button');
 cog.id='graphicsTimingCog';cog.type='button';cog.textContent='⚙';cog.title='Graphics timing settings';cog.setAttribute('aria-label','Graphics timing settings');cog.setAttribute('aria-expanded','false');cog.setAttribute('aria-controls','graphicsTimingSettings');
 menu.id='graphicsTimingSettings';menu.hidden=true;menu.setAttribute('role','group');menu.setAttribute('aria-label','Global super timing settings');
 transport.append(cog,modes,menu);
 function closeTiming(){menu.hidden=true;cog.setAttribute('aria-expanded','false');}
 cog.onclick=()=>{menu.hidden=!menu.hidden;cog.setAttribute('aria-expanded',String(!menu.hidden));};
 document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target)&&!cog.contains(e.target))closeTiming();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden){e.preventDefault();e.stopImmediatePropagation();closeTiming();}},true);

 const allowed=['graphic','lyrics','image','empty','group','sponsor','sponsor-slides','sponsor-logo','video'];
 for(const option of [...document.getElementById('cueType').options])if(!allowed.includes(option.value))option.remove();
}


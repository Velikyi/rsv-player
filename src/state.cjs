const { randomUUID } = require('node:crypto');
const sponsorLogic=require('./sponsor.cjs');
const {unifyRundown,sponsorLocked,protectSponsor}=require('./unified-rundown.cjs');
const{normalizeOutputs,sponsorOutput}=require('./outputs.cjs');
const mediaKinds=['sponsor','empty','image','video'];
const cueColours = require('../public/cue-colors.json').map(colour=>colour.value);
const lyricsTemplate={name:'Lyrics — two lines',file:'/templates/lyrics.html',channel:1,layer:20,fields:{text:''},kind:'lyrics'};
function templateKind(t){return t.kind==='lyrics'||t.file==='/templates/lyrics.html'?'lyrics':'graphic';}
function lyricText(cue){return cue.slides?.[cue.slideIndex||0]?.text||'';}
function validateSlides(slides){if(!Array.isArray(slides)||!slides.length||slides.length>500||slides.some(s=>typeof s.text!=='string'||s.text.length>1000||s.text.split('\n').length>2))throw new Error('Each song needs 1–500 slides, with at most two lines per slide');return slides.map(s=>({text:s.text}));}
const templates = [
 { id:'super-template', name:'Single line super', file:'/templates/super.html', channel:1, layer:20, fields:{text:'Petter Rong — Live production'} },
 { id:'title-template', name:'Opening title', file:'/templates/title.html', channel:1, layer:10, fields:{title:'LIVE PRODUCTION',subtitle:'Welcome to the show'} },
 { id:'speaker-template', name:'Speaker lower third', file:'/templates/lower-third.html', channel:1, layer:20, fields:{name:'Petter Rong',title:'Live production'} },
 { id:'bug-template', name:'Corner bug', file:'/templates/bug.html', channel:1, layer:30, fields:{label:'LIVE'} }
];
function sync(state) {
 const project=state.projects.find(p=>p.id===state.projectId)||state.projects[0];state.projectId=project.id;
 state.templates=project.templates;
 const rundown=project.rundowns.find(r=>r.id===state.rundownId)||project.rundowns[0];state.rundownId=rundown.id;state.rundown=rundown.cues;
 const playable=state.rundown.filter(c=>c.kind!=='group'&&!c.floated);
 if(!state.rundown.some(c=>c.kind!=='group'&&c.id===state.selectedId))state.selectedId=playable[0]?.id||null;
 const index=state.rundown.findIndex(c=>c.id===state.selectedId);
 state.previousId=state.rundown.slice(0,index).reverse().find(c=>c.kind!=='group'&&!c.floated)?.id||null;state.nextId=state.rundown.slice(index+1).find(c=>c.kind!=='group'&&!c.floated)?.id||null;
 return state;
}
function initial() {
 return sync({revision:0,channels:[{id:1,name:'Graphics',mode:'1080p50',driver:'browser',role:'graphics',audioEnabled:false,layers:[10,20,30]},sponsorOutput()],layers:{},timing:{mode:'manual',durationMs:5000},projectId:'demo-project',rundownId:'demo-rundown',projects:[{id:'demo-project',name:'Demo production',templates:structuredClone(templates),rundowns:[{id:'demo-rundown',name:'Main show',cues:templates.map((t,i)=>({id:['super','welcome','speaker','bug'][i],name:t.name,templateId:t.id,data:{...t.fields}}))}]}]});
}
function restore(saved) {
 const state=initial();
 if(saved.channels)command(state,{action:'configure',channels:saved.channels.map((c,i)=>({...c,id:i+1}))});
 if(saved.projects){state.projects=structuredClone(saved.projects);state.templates=saved.templates||state.templates;state.projectId=saved.projectId;state.rundownId=saved.rundownId;state.timing=saved.timing||state.timing;state.selectedId=saved.selectedId;}
 else if(saved.rundown){state.projects[0].rundowns[0].cues=saved.rundown.map(c=>{
  let template=state.templates.find(t=>t.file===c.template);
  if(!template){template={id:randomUUID(),name:c.name,file:c.template,channel:c.channel||1,layer:c.layer,fields:c.data||{}};state.templates.push(template);}
  return{id:c.id,name:c.name,templateId:template.id,data:c.data||{}};
 });}
 for(const project of state.projects){
  project.sponsor?.slides.forEach((slide,index)=>{if(slide.fullScreen===undefined)slide.fullScreen=index>=4;});
  if(!project.templates)project.templates=structuredClone(saved.templates||state.templates);
  for(const r of project.rundowns){
   unifyRundown(r);
  }
 }
 return sync(state);
}
function persisted(state){const {channels,projects,projectId,rundownId,timing,selectedId}=state;return {schemaVersion:3,channels,projects,projectId,rundownId,timing,selectedId};}
function route(state,template) {
 const channel=state.channels.find(c=>c.id===template.channel);
 if(template.channel!==1)throw Error('Graphics templates route to the graphics output');
 if(!channel||!channel.layers.includes(template.layer))throw new Error('Template channel/layer is not configured');
 return `${template.channel}:${template.layer}`;
}
function coreCommand(state,input) {
 if(input.action==='clear'&&input.outputScope!==undefined){if(!['graphics','media'].includes(input.outputScope))throw Error('Choose GFX or VB / STK');input={...input,lane:input.outputScope==='graphics'?'graphics':'sponsor'};}
 if(input.action==='trigger-selected')input={...input,action:'trigger',id:state.selectedId};
 if(input.action==='trigger'){
  const cue=state.rundown.find(c=>c.id===input.id),active=Object.values(state.layers).find(l=>l.id===input.id)||(state.mediaSession?.cueId===input.id&&state.mediaSession.mode!=='empty'?state.mediaSession:null);
  if(cue?.kind==='lyrics'){
   if(active&&active.slideIndex===(cue.slideIndex||0)&&cue.slideIndex===cue.slides.length-1){
    const next=state.rundown.slice(state.rundown.indexOf(cue)+1).find(c=>c.kind!=='group'&&!c.floated);if(next){state.selectedId=next.id;if(next.kind==='lyrics')next.slideIndex=0;}
    input={...input,action:'stop'};
   }else{if(active&&active.slideIndex===(cue.slideIndex||0))cue.slideIndex++;input={...input,action:'play'};}
  }
  else if(cue?.kind==='video') input={...input,action:'play'};
  else input={...input,action:active?'stop':'play'};
 }
 if(input.action==='take-selected'||input.action==='stop-selected')input={...input,action:input.action==='take-selected'?'play':'stop',id:state.selectedId};
 const {action,id,data}=input;
 protectSponsor(state,input);
 if(action==='sponsor-lock'){
  if(typeof input.locked!=='boolean')throw Error('Invalid sponsor lock');
  if(state.mediaSession?.kind!=='sponsor'||state.mediaSession.mode==='empty')throw Error('No Sponsorvegg is running');
  state.sponsorLock={locked:input.locked,cueId:state.mediaSession.cueId};
 }else if(action==='play-ready'){
  const active=Object.values(state.layers).find(layer=>layer.id===id&&layer.instance===input.instance);
  if(active&&active.kind!=='lyrics'&&active.holdStartedAt==null){active.holdStartedAt=Date.now();if(active.holdDurationMs)active.stopAt=active.holdStartedAt+active.holdDurationMs;}
 }else if(action==='monitor-volume'){
  if(typeof input.volume!=='number'||!Number.isFinite(input.volume)||input.volume<0||input.volume>1)throw Error('Invalid monitoring volume');
  state.channels.find(c=>c.id===2).monitorVolume=input.volume;
 }else if(action==='configure'){
  const channels=normalizeOutputs(input.channels),changed=new Set(channels.filter(c=>JSON.stringify(c)!==JSON.stringify(state.channels.find(old=>old.id===c.id))).map(c=>c.id));
  state.channels=channels;if(changed.has(1))state.layers={};if(changed.has(2))state.mediaSession=null;
 }else if(action==='select'){
  const cue=state.rundown.find(c=>c.id===id);if(!cue||cue.kind==='group')throw new Error('Select a playable cue');state.selectedId=id;if(cue.kind==='lyrics')cue.slideIndex=0;
 }else if(action==='select-next'||action==='select-previous'){
  const index=state.rundown.findIndex(c=>c.id===state.selectedId),cue=state.rundown[index],delta=action==='select-next'?1:-1;
  if(cue?.kind==='lyrics'&&(delta<0?cue.slideIndex>0:cue.slideIndex<cue.slides.length-1))cue.slideIndex+=delta;
  else{const target=(delta>0?state.rundown.slice(index+1):state.rundown.slice(0,index).reverse()).find(c=>c.kind!=='group'&&!c.floated);if(target){state.selectedId=target.id;if(target.kind==='lyrics')target.slideIndex=0;}}
 }else if(action==='move'){
  const index=state.rundown.findIndex(c=>c.id===id);if(index<0)throw new Error('Cue is not in this rundown');
  const length=state.rundown[index].kind==='group'?((state.rundown.slice(index+1).findIndex(c=>c.kind==='group')+1)||state.rundown.length-index):1;
  let anchor;
  if(input.offset===-1)anchor=index-1;else if(input.offset===1)anchor=index+length;else anchor=state.rundown.findIndex(c=>c.id===(input.beforeId||input.afterId));
  if(anchor<0||anchor>=state.rundown.length){if(input.offset)return state;throw Error('Unknown reorder target');}
  if(anchor>=index&&anchor<index+length)return state;
  if(state.rundown[index].kind==='group'){
   let heading=anchor;while(heading>=0&&state.rundown[heading].kind!=='group')heading--;
   if(heading>=0){if(input.afterId||input.offset===1){const next=state.rundown.findIndex((c,i)=>i>heading&&c.kind==='group');anchor=(next<0?state.rundown.length:next)-1;}else anchor=heading;}
  }
  let target=anchor+(input.afterId||input.offset===1?1:0);if(target>index)target-=length;
  const block=state.rundown.splice(index,length);state.rundown.splice(target,0,...block);
 }else if(action==='timing'){
  if(!['manual','auto'].includes(input.mode)||!Number.isInteger(input.durationMs)||input.durationMs<1||input.durationMs>86400000)throw new Error('Timing must be manual or auto with a duration of 1–86400000 milliseconds');
  for(const key of ['superSize','line1Size','line2Size'])if(input[key]!==undefined&&(!Number.isFinite(input[key])||input[key]<25||input[key]>200))throw Error('Super size must be 25–200 percent');
  if(input.superBackdropEnabled!==undefined&&typeof input.superBackdropEnabled!=='boolean')throw Error('Choose whether the super background is enabled');
  if(input.superBackdropOpacity!==undefined&&(!Number.isFinite(input.superBackdropOpacity)||input.superBackdropOpacity<0||input.superBackdropOpacity>100))throw Error('Background opacity must be 0–100 percent');
  state.timing={...state.timing,...Object.fromEntries(['superBackdropEnabled','superBackdropOpacity'].filter(key=>input[key]!==undefined).map(key=>[key,input[key]])),...Object.fromEntries(['superSize','line1Size','line2Size'].filter(key=>input[key]!==undefined).map(key=>[key,input[key]])),mode:input.mode,durationMs:input.durationMs,autoFollow:input.autoFollow??state.timing.autoFollow??false};
  for(const layer of Object.values(state.layers))if(layer.kind!=='lyrics'){layer.holdDurationMs=input.mode==='auto'?input.durationMs:null;layer.stopAt=layer.holdDurationMs&&Number.isFinite(layer.holdStartedAt)?layer.holdStartedAt+layer.holdDurationMs:null;}
 }else if(action==='project-add'){
  if(!input.name?.trim())throw new Error('Enter a project name');
  const p={id:randomUUID(),name:input.name.trim(),templates:[],rundowns:[{id:randomUUID(),name:'Main show',cues:[]}]};state.projects.push(p);state.projectId=p.id;state.rundownId=p.rundowns[0].id;
 }else if(action==='project-logo'){
  const project=state.projects.find(p=>p.id===(input.projectId||state.projectId));if(!project)throw Error('Unknown project');
  if(input.assetId!==null&&typeof input.assetId!=='string')throw Error('Invalid project logo');project.logoAssetId=input.assetId;
 }else if(action==='project-select'){
  if(!state.projects.some(p=>p.id===id))throw new Error('Unknown project');state.projectId=id;state.rundownId=state.projects.find(p=>p.id===id).rundowns[0].id;
 }else if(action==='rundown-add'){
  if(!input.name?.trim())throw new Error('Enter a rundown name');const r={id:randomUUID(),name:input.name.trim(),cues:[],unified:true};state.projects.find(p=>p.id===state.projectId).rundowns.push(r);state.rundownId=r.id;
 }else if(action==='rundown-rename'){
  const project=state.projects.find(p=>p.id===(input.projectId||state.projectId));
  const show=project?.rundowns.find(r=>r.id===(id||state.rundownId));if(!show)throw Error('Unknown show');
  if(typeof input.name!=='string'||!input.name.trim())throw Error('Enter a show name');
  show.name=input.name.trim();
 }else if(action==='rundown-combine'){
  const project=state.projects.find(p=>p.id===(input.projectId||state.projectId));if(!project)throw Error('Unknown project');
  const main=project.rundowns.find(r=>r.id===input.mainId),sponsor=project.rundowns.find(r=>r.id===input.sponsorId);if(!main||!sponsor||main===sponsor)throw Error('Choose two different shows in the same project');
  if(!input.name?.trim())throw Error('Enter a show name');
  const mapping=new Map(),copy=cue=>{const c=structuredClone(cue);c.id=randomUUID();mapping.set(cue.id,c.id);return c;};
  const cues=[...new Map([...main.cues,...sponsor.cues].map(c=>[c.id,c])).values()].map(copy),sponsorCues=(sponsor.sponsorCues||[]).map(copy);
  const combined={...structuredClone(main),id:randomUUID(),name:input.name.trim(),cues,sponsorCues,selectedId:mapping.get(main.selectedId)||cues[0]?.id||null,sponsorSelectedId:mapping.get(sponsor.sponsorSelectedId)||sponsorCues[0]?.id||null};
  project.rundowns.push(combined);state.projectId=project.id;state.rundownId=combined.id;state.selectedId=combined.selectedId;
 }else if(action==='rundown-select'){
  if(!state.projects.find(p=>p.id===state.projectId).rundowns.some(r=>r.id===id))throw new Error('Unknown rundown');state.rundownId=id;
 }else if(action==='template-save'){
  const t=input.template;
  if(!t?.name?.trim()||!/^\/templates\/[\w./-]+\.html$/.test(t.file)||t.file.includes('..'))throw new Error('Choose an HTML file under templates');
  route(state,t);if(!t.fields||typeof t.fields!=='object'||Array.isArray(t.fields))throw new Error('Fields must be a JSON object');
  if(Object.values(state.layers).some(l=>l.templateId===t.id))throw new Error('Stop active instances before changing this template');
  const index=state.templates.findIndex(x=>x.id===t.id);const value={...t,kind:templateKind(t),id:index<0?randomUUID():t.id};if(index>=0&&templateKind(state.templates[index])!==value.kind&&state.projects.flatMap(p=>p.rundowns).flatMap(r=>r.cues).some(c=>c.templateId===t.id))throw new Error('Cannot change the type of a template used by cues');if(index<0)state.templates.push(value);else state.templates[index]=value;
 }else if(action==='sponsor-save'){
  const project=state.projects.find(p=>p.id===state.projectId);project.sponsor=sponsorLogic.validate(input.config);
 }else if(action==='special-add'){
  if(!mediaKinds.includes(input.kind))throw Error('Unknown media cue type');
  const index=input.beforeId?state.rundown.findIndex(c=>c.id===input.beforeId):state.rundown.length;if(index<0)throw Error('Insertion cue missing');
  const project=state.projects.find(p=>p.id===state.projectId);if(!project.sponsor)project.sponsor=sponsorLogic.defaults();
  if(input.kind==='sponsor'&&!['full','slides','logo'].includes(input.sponsorMode||'full'))throw Error('Unknown sponsor mode');
  state.rundown.splice(index,0,{id:randomUUID(),kind:input.kind,name:input.name||({sponsor:'Sponsorvegg',empty:'EMPTY',image:'Image',video:'VB video'})[input.kind],sponsorMode:input.sponsorMode||'full',longFade:Boolean(input.longFade),assetId:input.assetId||null,useBackground:Boolean(input.useBackground),...(input.kind==='empty'?{outputScope:'media'}:{}),data:{}});
 }else if(action==='group-add'){
  const index=input.beforeId?state.rundown.findIndex(c=>c.id===input.beforeId):state.rundown.length;if(index<0)throw Error('Insertion cue missing');
  state.rundown.splice(index,0,{id:randomUUID(),kind:'group',name:input.name?.trim()||'New group',data:{}});
 }else if(action==='song-add'){
  const slides=validateSlides(input.slides);const index=input.beforeId?state.rundown.findIndex(c=>c.id===input.beforeId):state.rundown.length;if(index<0)throw new Error('Insertion cue is no longer in this rundown');
  let t=state.templates.find(t=>t.kind==='lyrics'||t.file===lyricsTemplate.file);
  if(!t){t={...structuredClone(lyricsTemplate),id:randomUUID(),layer:state.channels[0].layers.includes(20)?20:state.channels[0].layers[0]};state.templates.push(t);}
  state.rundown.splice(index,0,{id:randomUUID(),kind:'lyrics',name:input.name?.trim()||'New song',templateId:t.id,data:{},slides,slideIndex:0});
 }else if(action==='add'){
  const t=state.templates.find(t=>t.id===input.templateId);if(!t)throw new Error('Unknown template');
  if(templateKind(t)==='lyrics')throw new Error('Add lyrics templates as song cues');
  const index=input.beforeId?state.rundown.findIndex(c=>c.id===input.beforeId):state.rundown.length;
  if(index<0)throw new Error('Insertion cue is no longer in this rundown');
  state.rundown.splice(index,0,{id:randomUUID(),name:input.name||t.name,templateId:t.id,data:{...t.fields,...input.data}});
 }else if(action==='clear'){
  if(input.disableLock===true&&state.sponsorLock)state.sponsorLock={...state.sponsorLock,locked:false};
  if(input.lane!=='graphics'){state.mediaSession=null;state.sponsorLock=null;}
  for(const key of Object.keys(state.layers))if(input.lane!=='sponsor'&&(!input.channel||key.startsWith(`${input.channel}:`)))delete state.layers[key];
 }else{
  const project=state.projects.find(p=>p.rundowns.some(r=>r.cues.some(c=>c.id===id)));
  const cue=project?.rundowns.flatMap(r=>r.cues).find(c=>c.id===id);if(!cue)throw new Error('Unknown cue');
  const template=mediaKinds.includes(cue.kind)||cue.kind==='group'?{fields:{}}:project.templates.find(t=>t.id===cue.templateId);if(!template)throw new Error('Unknown template');
  // Stopping a cue remains possible even if its original route is no longer configured.
  const active=Object.entries(state.layers).find(([,layer])=>layer.id===id);
  if(action==='cue-template'){
   const target=project.templates.find(t=>t.id===input.templateId);if(!target)throw new Error('Unknown project template');
   if(templateKind(target)!==(cue.kind==='lyrics'?'lyrics':'graphic'))throw new Error('Cue and template must have the same type');
   const key=route(state,target);if(cue.templateId===target.id)return state;
   cue.templateId=target.id;cue.data=Object.fromEntries(Object.entries(target.fields).map(([name,value])=>[name,cue.data[name]??value]));
   if(active){delete state.layers[active[0]];state.layers[key]={...cue,template:target.file,channel:target.channel,layer:target.layer,data:{...cue.data,...(cue.kind==='lyrics'?{text:cue.slides[active[1].slideIndex]?.text||''}:{})},slideIndex:active[1].slideIndex,instance:state.revision+1,stopAt:active[1].stopAt,holdDurationMs:active[1].holdDurationMs,holdStartedAt:active[1].holdStartedAt};}
  }
  else if(action==='stop'){
   const mediaActive=state.mediaSession?.cueId===id&&state.mediaSession.mode!=='empty';
   if(state.mediaSession?.cueId===id){const wasVideo=state.mediaSession.kind==='video';state.sponsorLock=null;state.mediaSession={...state.mediaSession,id:randomUUID(),mode:'empty',kind:'empty',entries:[],loop:[],stepAt:Date.now(),cued:false,playing:false,fadeMs:wasVideo?2000:1500,audioFadeMs:wasVideo?2000:6000};}
   if(active)delete state.layers[active[0]];
   if((active||mediaActive&&cue.kind==='image')&&cue.kind!=='lyrics'&&state.timing.autoFollow&&state.selectedId===id){const i=state.rundown.findIndex(c=>c.id===id),next=state.rundown.slice(i+1).find(c=>c.kind!=='group'&&!c.floated);if(next){state.selectedId=next.id;if(next.kind==='lyrics')next.slideIndex=0;}}
  }
  else if(action==='empty-save'){if(cue.kind!=='empty'||!['graphics','media'].includes(input.outputScope)||typeof input.disableLock!=='boolean')throw Error('Invalid Clear settings');cue.outputScope=input.outputScope;cue.disableLock=input.disableLock;}
  else if(action==='image-save'){if(cue.kind!=='image')throw Error('Not an image cue');if(input.assetId!==undefined)cue.assetId=input.assetId;if(input.useBackground!==undefined)cue.useBackground=Boolean(input.useBackground);}
  else if(action==='video-save'){if(cue.kind!=='video')throw Error('Not a VB video cue');if(input.assetId!==undefined)cue.assetId=input.assetId;}
  else if(action==='sponsor-take'){if(cue.kind!=='sponsor')throw Error('Not a sponsor cue');state.selectedId=id;if(state.mediaSession?.cueId===id&&state.mediaSession.mode!=='empty'&&state.mediaSession.config){state.mediaSession.manualTake=input.assetId;}else{state.mediaSession={id:randomUUID(),pending:true,cueId:id,projectId:project.id,kind:'sponsor',mode:cue.sponsorMode,longFade:cue.longFade,manualTake:input.assetId,previous:state.mediaSession};state.sponsorLock={locked:!cue.sponsorFinal,cueId:cue.id};}}
  else if(action==='sponsor-cue-save'){if(cue.kind!=='sponsor'||!['full','slides','logo'].includes(input.sponsorMode))throw Error('Unknown sponsor mode');cue.sponsorMode=input.sponsorMode;cue.longFade=Boolean(input.longFade);if(input.sponsorFinal!==undefined)cue.sponsorFinal=Boolean(input.sponsorFinal);}
  else if(action==='delete'){for(const p of state.projects)for(const r of p.rundowns)r.cues=r.cues.filter(c=>c.id!==id);if(active)delete state.layers[active[0]];}
  else if(action==='cue-float'){if(cue.kind==='group')throw Error('Float individual cues');if(typeof input.floated!=='boolean')throw Error('Invalid float state');cue.floated=input.floated;if(cue.floated&&state.selectedId===id){const index=state.rundown.findIndex(c=>c.id===id),next=state.rundown.slice(index+1).find(c=>c.kind!=='group'&&!c.floated)||state.rundown.slice(0,index).reverse().find(c=>c.kind!=='group'&&!c.floated);state.selectedId=next?.id||null;}}
  else if(action==='cue-review'){if(typeof input.needsReview!=='boolean')throw new Error('Review flag must be true or false');cue.needsReview=input.needsReview;}
  else if(action==='cue-colour'){if(!cueColours.includes(input.colour))throw new Error('Choose a preset cue colour');cue.colour=input.colour;}
  else if(action==='edit'){if(!input.name?.trim())throw new Error('Enter a cue name');cue.name=input.name.trim();}
  else if(action==='song-save'){if(cue.kind!=='lyrics')throw new Error('Not a song cue');cue.slides=validateSlides(input.slides);cue.slideIndex=Math.min(cue.slideIndex||0,cue.slides.length-1);}
  else if(action==='song-slide-add'){
   if(cue.kind!=='lyrics'||!Number.isInteger(input.index)||input.index<0||input.index>cue.slides.length)throw new Error('Unknown slide insertion point');
   if(cue.slides.length>=500)throw new Error('Maximum 500 slides');cue.slides.splice(input.index,0,{text:''});
   if(active&&active[1].slideIndex>=input.index)active[1].slideIndex++;if(cue.slideIndex>=input.index)cue.slideIndex++;
  }
  else if(action==='song-slide-delete'){
   if(cue.kind!=='lyrics'||!Number.isInteger(input.index)||!cue.slides[input.index])throw new Error('Unknown lyrics slide');
   if(cue.slides.length===1)throw new Error('Keep at least one slide in the song');cue.slides.splice(input.index,1);
   if(active){if(active[1].slideIndex===input.index)delete state.layers[active[0]];else if(active[1].slideIndex>input.index)active[1].slideIndex--;}
   cue.slideIndex=Math.max(0,Math.min(cue.slideIndex-(input.index<cue.slideIndex?1:0),cue.slides.length-1));
  }
  else if(action==='song-slide-move'){
   if(cue.kind!=='lyrics'||!Number.isInteger(input.index)||!cue.slides[input.index])throw new Error('Unknown lyrics slide');
   const selected=cue.slides[cue.slideIndex],onAir=active?cue.slides[active[1].slideIndex]:null;
   let target;if(input.offset===1||input.offset===-1)target=Math.max(0,Math.min(cue.slides.length-1,input.index+input.offset));
   else{const anchor=Number(input.beforeId??input.afterId);if(!Number.isInteger(anchor)||!cue.slides[anchor])throw new Error('Unknown slide reorder target');if(anchor===input.index)return state;target=anchor+(input.afterId!==undefined?1:0)-(input.index<anchor?1:0);}
   const [slide]=cue.slides.splice(input.index,1);cue.slides.splice(target,0,slide);cue.slideIndex=cue.slides.indexOf(selected);if(active)active[1].slideIndex=cue.slides.indexOf(onAir);
  }
  else if(action==='lyric-slide'){
   if(cue.kind!=='lyrics'||!Number.isInteger(input.index)||!cue.slides[input.index])throw new Error('Unknown lyrics slide');cue.slideIndex=input.index;state.selectedId=id;
   if(input.play&&cue.floated)throw Error('Unfloat this cue before playing.');
   if(input.play){const key=route(state,template);state.layers[key]={...cue,template:template.file,channel:template.channel,layer:template.layer,data:{...template.fields,...cue.data,text:lyricText(cue)},instance:active?.[1].instance||state.revision+1,stopAt:null};}
  }
  else if(action==='update'){
   if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Data must be an object');if(cue.kind==='lyrics')for(const [key,min,max]of [['fontSize',24,160],['lift',0,800]])if(data[key]!==undefined&&(!Number.isFinite(data[key])||data[key]<min||data[key]>max))throw Error('Invalid lyrics '+key);cue.data={...cue.data,...data};if(active&&input.updateLive!==false)active[1].data=cue.kind==='lyrics'?{...active[1].data,...cue.data,text:cue.slides[active[1].slideIndex||0]?.text||''}:{...cue.data};
  }else if(action==='next'){if(active)active[1].step=(active[1].step||0)+1;}
  else if(action==='play'){
   if(cue.kind==='group')throw Error('Group headings cannot be played');
   if(cue.floated)throw Error('Unfloat this cue before playing.');
   if(state.rundown.some(c=>c.id===id))state.selectedId=id;
   if(cue.kind==='empty'){
    if(cue.disableLock&&state.sponsorLock)state.sponsorLock={...state.sponsorLock,locked:false};
    if(cue.outputScope==='graphics'){
     state.layers={};if(state.timing.autoFollow){const index=state.rundown.findIndex(c=>c.id===id),next=state.rundown.slice(index+1).find(c=>c.kind!=='group'&&!c.floated);if(next)state.selectedId=next.id;}
     state.revision++;return sync(state);
    }
   }
   if(cue.kind==='video'){
    const current=state.mediaSession?.cueId===id&&state.mediaSession.mode==='video'?state.mediaSession:null;
    if(current&&current.fading){state.revision++;return sync(state);}
    if(current&&current.playing){
     current.fading=true;current.fadeStartedAt=Date.now();
     state.revision++;return sync(state);
    }
    if(current&&current.cued){
     state.mediaSession={...current,cued:false,playing:true,startedAt:Date.now(),stepAt:Date.now()};
     state.revision++;return sync(state);
    }
    state.mediaSession={id:randomUUID(),pending:true,cueId:id,projectId:project.id,kind:'video',mode:'video',cued:true,playing:false,previous:state.mediaSession};
    state.sponsorLock=null;state.revision++;return sync(state);
   }
   if(mediaKinds.includes(cue.kind)){
    // Locked sponsor output ignores STK / EMPTY takes, while the rundown keeps moving.
    if(sponsorLocked(state)&&['image','empty'].includes(cue.kind)){
     if(state.timing.autoFollow){const index=state.rundown.findIndex(c=>c.id===id),next=state.rundown.slice(index+1).find(c=>c.kind!=='group'&&!c.floated);if(next){state.selectedId=next.id;if(next.kind==='lyrics')next.slideIndex=0;}}
     state.revision++;return sync(state);
    }
    state.mediaSession={id:randomUUID(),pending:true,cueId:id,projectId:project.id,kind:cue.kind,mode:cue.sponsorMode,longFade:cue.longFade,assetId:cue.assetId,previous:state.mediaSession};
    state.sponsorLock=cue.kind==='sponsor'?{locked:!cue.sponsorFinal,cueId:cue.id}:null;
    state.revision++;return sync(state);
   }
   const key=route(state,template),lyrics=cue.kind==='lyrics';state.layers[key]={...cue,template:template.file,channel:template.channel,layer:template.layer,data:{...template.fields,...cue.data,...data,...(lyrics?{text:lyricText(cue)}:{})},instance:lyrics&&active?active[1].instance:state.revision+1,stopAt:null,holdStartedAt:null,holdDurationMs:!lyrics&&state.timing.mode==='auto'?state.timing.durationMs:null};
  }else throw new Error('Unknown action');
 }
 state.revision++;return sync(state);
}
function command(state,input){
 let targetId=input.rundownId,lane=input.lane;
 if(!targetId&&input.action==='stop'&&input.id){
  const r=state.projects.flatMap(p=>p.rundowns).find(r=>r.cues.some(c=>c.id===input.id));if(r){targetId=r.id;lane='graphics';}
 }
 if(!targetId){const result=coreCommand(state,input);const r=state.projects.find(p=>p.id===state.projectId)?.rundowns.find(r=>r.id===state.rundownId);if(r)r.selectedId=state.selectedId;return result;}
 const project=state.projects.find(p=>p.rundowns.some(r=>r.id===targetId));if(!project)throw Error('Unknown controller rundown');
 const rundown=project.rundowns.find(r=>r.id===targetId),previous={projectId:state.projectId,rundownId:state.rundownId,selectedId:state.selectedId};
 const graphics=rundown.cues,isSponsor=lane==='sponsor'&&!rundown.unified;
 if(isSponsor)rundown.cues=rundown.sponsorCues||[];
 state.projectId=project.id;state.rundownId=rundown.id;state.selectedId=isSponsor?rundown.sponsorSelectedId:rundown.selectedId||(previous.rundownId===targetId?previous.selectedId:null);sync(state);
 try{coreCommand(state,input);if(isSponsor){rundown.sponsorCues=rundown.cues;rundown.sponsorSelectedId=state.selectedId;}else{rundown.selectedId=state.selectedId;if(previous.rundownId===targetId)previous.selectedId=state.selectedId;}}
 finally{if(isSponsor)rundown.cues=graphics;Object.assign(state,previous);sync(state);}
 return state;
}
module.exports={initial,command,restore,persisted,sync};

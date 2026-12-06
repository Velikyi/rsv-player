const {randomUUID}=require('node:crypto');
function defaults(){return{id:randomUUID(),background:null,logo:null,heading:null,slides:Array.from({length:9},(_,i)=>({id:randomUUID(),name:`Sponsor slide ${i+1}`,assetId:null,header:i!==8,fullScreen:i>=4})),videos:Array.from({length:5},(_,i)=>({id:randomUUID(),name:`Video ${i+1}`,assetId:null,group:i<3?'A':'B'})),music:[],targetPlays:5,startTime:'18:00',deadline:'18:55',timeZone:'Europe/Oslo',safetyMs:60000,crossfadeMs:1000,musicFadeMs:2500,longFadeMs:6000,minHoldMs:1000};}
function validate(config){
 const c=structuredClone(config);
 if(!Array.isArray(c.slides)||c.slides.length<1||c.slides.length>100||!Array.isArray(c.videos)||c.videos.length>50||!Array.isArray(c.music)||c.music.length>100)throw Error('Invalid sponsor media lists');
 if(!Number.isInteger(c.targetPlays)||c.targetPlays<1||c.targetPlays>30||!/^([01]\d|2[0-3]):[0-5]\d$/.test(c.deadline))throw Error('Invalid target plays or deadline');
 for(const key of ['safetyMs','crossfadeMs','musicFadeMs','longFadeMs','minHoldMs'])if(!Number.isFinite(c[key])||c[key]<0||c[key]>60000)throw Error(`Invalid ${key}`);
 for(const row of [...c.slides,...c.videos,...c.music])if(!row.id||typeof row.name!=='string'||row.assetId!==null&&typeof row.assetId!=='string')throw Error('Invalid media element');
 if(c.videos.some(v=>!['A','B'].includes(v.group)))throw Error('Choose video group A or B');
 return c;
}
function deadlineAt(now,clock,timeZone='Europe/Oslo'){
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));
 const [h,m]=clock.split(':').map(Number);return now+(h*3600+m*60-(+p.hour*3600 + +p.minute*60 + +p.second))*1000-now%1000;
}
function slideEntries(c){return[{type:'slide',assetId:c.logo,header:false,name:'Logo'},...c.slides,...c.slides].map(s=>({...s,type:'slide'}));}
function plan(config,library,now=Date.now()){
 const c=validate(config),startAt=Math.max(now,deadlineAt(now,config.startTime||'18:00',config.timeZone)),deadline=deadlineAt(now,c.deadline,c.timeZone),cutoff=deadline-c.safetyMs,slides=slideEntries(c),groups=['A','B'].map(g=>c.videos.filter(v=>v.group===g));
 const missing=[c.background,c.logo,c.heading,...c.slides.map(s=>s.assetId),...c.videos.map(v=>v.assetId)].filter(id=>!id||library[id]?.status!=='ready');
 const playable=groups.map(group=>group.filter(v=>library[v.assetId]?.status==='ready'&&library[v.assetId].duration>0));
 const allVideos=playable.flat();let plays=c.targetPlays,holdMs=10000;
 while(plays>0){
  const videoMs=plays*(allVideos.reduce((n,v)=>n+library[v.assetId].duration*1000,0)+playable.filter(g=>g.length).length*c.crossfadeMs);
  const slots=plays*2*slides.length;
  holdMs=(cutoff-startAt-videoMs)/slots-c.crossfadeMs;
  if(allVideos.length===c.videos.length&&allVideos.length&&holdMs>=Math.max(250,c.minHoldMs))break;
  plays--;
 }
 if(!plays)holdMs=10000;
 return{deadline,cutoff,holdMs:Math.round(holdMs),plays,requestedPlays:c.targetPlays,slideCount:slides.length,slideBlockMs:slides.length*(Math.round(holdMs)+c.crossfadeMs),groups:playable,missingCount:missing.length,videoRoundMs:allVideos.reduce((n,v)=>n+library[v.assetId].duration*1000,0)};
}
function createSession(cue,config,library,now,previous){
 const p=plan(config,library,now),mode=cue.sponsorMode||'full';
 if(!config.logo||!config.background||[config.logo,config.background].some(id=>library[id]?.status!=='ready'))throw Error('Import a ready logo and background before playing the sponsor wall');
 if(mode!=='logo'&&config.slides.some(s=>!s.assetId||library[s.assetId]?.status!=='ready'))throw Error('Every sponsor slide must be ready before play');
 if(mode!=='logo'&&config.slides.some(s=>s.header)&&(!config.heading||library[config.heading]?.width!==1920||library[config.heading]?.height!==1080))throw Error('Replace the heading with the full-HD 1920×1080 PNG before playing slides');
 const entries=[],slides=slideEntries(config),slot=p.holdMs+config.crossfadeMs;
 if(mode==='logo')entries.push({type:'slide',assetId:config.logo,header:false,name:'Logo',durationMs:null});
 else if(mode==='full'&&p.plays){
  for(let round=0;round<p.plays;round++)for(let group=0;group<2;group++){
   entries.push(...slides.map(s=>({...s,durationMs:slot,block:`${round}:${group}`})));
   entries.push(...p.groups[group].map(v=>({...v,type:'video',durationMs:Math.ceil(library[v.assetId].duration*1000),group:group?'B':'A'})));
   if(p.groups[group].length)entries.push({type:'settle',durationMs:config.crossfadeMs});
  }
 }
 return{id:randomUUID(),kind:'sponsor',cueId:cue.id,projectId:cue.projectId,mode,fadeMs:mode==='logo'?(config.longFadeMs??6000):undefined,config:structuredClone(config),plan:p,backgroundStartedAt:previous?.config?.background===config.background?(previous.backgroundStartedAt||previous.startedAt||now):now,startedAt:now,step:0,stepAt:now,entries,loop:slides.map(s=>({...s,durationMs:slot,block:'loop'})),loopIndex:0,looping:!entries.length,previousSession:previous?.id,phase:mode==='logo'?'logo':p.plays&&mode==='full'?'scheduled':'slides',musicIndex:previous?.musicIndex??0};
}
function currentEntry(s){return s.looping?s.loop?.[s.loopIndex%s.loop.length]:s.entries?.[s.step];}
function advance(s,now=Date.now()){
 if(s.mode==='logo'||s.mode==='image'||s.mode==='empty')return false;
 let next=s.step+1;
 // Never enter a video group unless the whole remaining group fits before cutoff.
 const candidate=s.entries[next];
 if(!s.looping&&candidate?.type==='video'&&s.entries[s.step]?.type!=='video'){
  let groupMs=s.config.crossfadeMs;
  for(let i=next;i<s.entries.length&&s.entries[i].type==='video';i++)groupMs+=s.entries[i].durationMs;
  if(now+groupMs>s.plan.cutoff){s.looping=true;s.loopIndex=0;s.phase='slides';s.stepAt=now;return true;}
 }
 if(s.looping)s.loopIndex++;else if(next>=s.entries.length){s.looping=true;s.loopIndex=0;s.phase='slides';}else s.step=next;
 s.stepAt=now;return true;
}
module.exports={defaults,validate,deadlineAt,slideEntries,plan,createSession,currentEntry,advance};

// A manual take moves the automation cursor; subsequent timed steps continue normally.
function take(session,assetId,library,now=Date.now()){
 if(!library[assetId]||library[assetId].status!=='ready')throw Error('Media is not ready');
 const c=session.config,slide=assetId===c.logo?{assetId,name:'Logo',header:false}:c.slides.find(s=>s.assetId===assetId),video=c.videos.find(v=>v.assetId===assetId);
 if(!slide&&!video)throw Error('Media is not part of the active sponsor configuration; retake the cue after changing assets');
 if(session.looping&&slide){session.loopIndex=session.loop.findIndex(s=>s.assetId===assetId);}
 else{
  const matches=session.entries.map((e,i)=>e.assetId===assetId?i:-1).filter(i=>i>=0),index=matches.find(i=>i>session.step)??matches[0];
  if(index!==undefined){session.step=index;session.looping=false;}
  else{session.entries=[{...(slide||video),type:slide?'slide':'video',durationMs:slide?session.mode==='logo'?null:session.plan.holdMs+c.crossfadeMs:Math.ceil(library[assetId].duration*1000)}];session.step=0;session.looping=false;}
 }
 session.stepAt=now;session.manualTakeAt=now;return session;
}
module.exports.take=take;

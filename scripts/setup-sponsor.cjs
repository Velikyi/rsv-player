const fs=require('node:fs');const {defaults}=require('../src/sponsor.cjs');
(async()=>{const base=process.env.PLAYER_URL||'http://127.0.0.1:3100',ids=JSON.parse(fs.readFileSync('.local/sponsor-import.json')),assets=JSON.parse(fs.readFileSync('.local/media/library.json'));let state=await(await fetch(base+'/api/state')).json();
 async function send(input){const r=await fetch(base+'/api/command',{method:'POST',body:JSON.stringify(input)}),body=await r.json();if(!r.ok)throw Error(body.error);state=body;}
 const project=state.projects.find(p=>p.id===state.projectId),c=project.sponsor||defaults();Object.assign(c,{background:ids.background,logo:ids.logo,heading:ids.heading});
 c.slides=c.slides.map((s,i)=>({...s,name:`Sponsor slide ${String(i+1).padStart(2,'0')}`,assetId:ids.slides[i],header:i!==8}));
 c.videos=ids.videos.map((assetId,i)=>({id:c.videos[i]?.id||require('node:crypto').randomUUID(),name:assets[assetId].name,assetId,group:i<3?'A':'B'}));
 c.music=ids.music.map((assetId,i)=>({id:c.music[i]?.id||require('node:crypto').randomUUID(),name:assets[assetId].name,assetId}));await send({action:'sponsor-save',config:c});
 const name='Sponsorvegg · før konsert';const existing=project.rundowns.find(r=>r.name===name);
 if(existing)await send({action:'rundown-select',id:existing.id});else{
 await send({action:'rundown-add',name});
 for(const cue of [{kind:'sponsor',sponsorMode:'full',name:'Sponsorvegg 1'},{kind:'sponsor',sponsorMode:'logo',name:'Logo'},{kind:'sponsor',sponsorMode:'slides',name:'Sponsorvegg 2'},{kind:'sponsor',sponsorMode:'logo',name:'Logo · før konsert',longFade:true},{kind:'empty',name:'EMPTY'}])await send({action:'special-add',...cue});
 }
 console.log(JSON.stringify({project:project.name,rundown:state.rundown.map(c=>c.name),heading:[assets[ids.heading].width,assets[ids.heading].height],videoOrder:c.videos.map(v=>v.name)},null,2));
})();

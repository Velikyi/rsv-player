const fs=require('node:fs'),assert=require('node:assert/strict');
const titles=new Map(Object.entries({
 'Nå Tennes Tusen Julelys / Gloria':'Nå tennes tusen julelys / Gloria',
 'Nå Tennes Tusen Julelys':'Nå tennes tusen julelys',
 'Øyfolkets Jul':'Øyfolkets jul',
 'Engelen Min':'Engelen min',
 'Selmas Sang':'Selmas sang',
 'Viskar En Bön':'Viskar en bön',
 'För Din Skull Ska Jag Sjunga Ändå':'För din skull ska jag sjunga ändå',
 'Det Är Inte Förgäves':'Det är inte förgäves',
 'I Natt Föds Ett Hopp':'I natt föds ett hopp',
 'Når Snøen Smelter':'Når snøen smelter',
 'Himlen I Min Famn':'Himlen i min famn',
 'O Helga Natt':'O helga natt',
 'Deilig Er Jorden':'Deilig er jorden'
}));
(async()=>{
 const base='http://127.0.0.1:3100',before=await(await fetch(base+'/api/state')).json(),project=before.projects.find(p=>p.id===before.projectId),show=project.rundowns.find(r=>r.id===before.rundownId);assert.equal(show.name,'Torsdag · Crescat');
 fs.writeFileSync('artifacts/crescat/before-title-case.json',JSON.stringify(before,null,2));
 const commands=[];
 for(const cue of show.cues){
  if(cue.kind==='group'){
   const match=/^(\d+ - )(.*)$/.exec(cue.name),next=match&&titles.get(match[2]);if(next)commands.push({action:'edit',id:cue.id,name:match[1]+next});
  }else if(cue.kind==='lyrics'){
   if(titles.has(cue.name))commands.push({action:'edit',id:cue.id,name:titles.get(cue.name)});
  }else if(cue.kind!=='image'&&cue.data?.name&&titles.has(cue.data.name)){
   const next=titles.get(cue.data.name);commands.push({action:'update',id:cue.id,data:{name:next},updateLive:false});
   if(cue.name==='SUPER · '+cue.data.name)commands.push({action:'edit',id:cue.id,name:'SUPER · '+next});
  }
 }
 for(const input of commands){const r=await fetch(base+'/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...input,rundownId:show.id,lane:'graphics'})});if(!r.ok)throw Error(await r.text());}
 const after=await(await fetch(base+'/api/state')).json(),result=after.projects.find(p=>p.id===project.id).rundowns.find(r=>r.id===show.id);
 for(const cue of result.cues){const old=show.cues.find(c=>c.id===cue.id);assert.equal(cue.colour,old.colour);assert.equal(cue.needsReview,old.needsReview);if(cue.data?.title!==undefined)assert.equal(cue.data.title,old.data.title);if(cue.kind==='lyrics')assert.deepEqual(cue.slides,old.slides);}
 assert.deepEqual(result.sponsorCues,show.sponsorCues);assert.deepEqual(after.projects.filter(p=>p.id!==project.id),before.projects.filter(p=>p.id!==project.id));
 for(const r of after.projects.find(p=>p.id===project.id).rundowns.filter(r=>r.id!==show.id))assert.deepEqual(r,project.rundowns.find(old=>old.id===r.id));
 assert.ok(result.cues.some(c=>c.name==='34 - Deilig er jorden'));
 console.log(JSON.stringify({result:'PASS',changes:commands.length,titles:result.cues.filter(c=>c.kind==='group').map(c=>c.name)}));
})().catch(e=>{console.error(e);process.exitCode=1;});

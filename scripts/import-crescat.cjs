const fs=require('node:fs'),assert=require('node:assert/strict');
const {restore,command,persisted}=require('../src/state.cjs');
const plan=require('../artifacts/crescat/import-plan.json'),slides=require('../artifacts/crescat/deilig-er-jorden-slides.json');
async function build(source,apply){
 const project=source.projects.find(p=>p.id===source.projectId),original=project.rundowns.find(r=>r.id===source.rundownId);
 const one=project.templates.find(t=>t.file==='/templates/jul-super-name.html'&&t.fields.line1!==undefined),two=project.templates.find(t=>t.file==='/templates/jul-super-name-title.html');assert.ok(one&&two);
 let state=await apply({action:'rundown-add',name:'Torsdag · Crescat'}),show=state.rundownId;
 function list(s,lane){const r=s.projects.find(p=>p.id===project.id).rundowns.find(r=>r.id===show);return lane==='sponsor'?r.sponsorCues||[]:r.cues;}
 async function create(input,lane='graphics'){
  const ids=new Set(list(state,lane).map(c=>c.id));state=await apply({...input,rundownId:show,lane});const cue=list(state,lane).find(c=>!ids.has(c.id));assert.ok(cue,JSON.stringify(input));return cue;
 }
 async function change(input,lane='graphics'){state=await apply({...input,rundownId:show,lane});}
 // Preserve the show's independent sponsor controls and the shared project media configuration.
 for(const cue of original.sponsorCues||[]){const copy=await create({action:'special-add',kind:cue.kind,name:cue.name,sponsorMode:cue.sponsorMode,longFade:cue.longFade,assetId:cue.assetId,useBackground:cue.useBackground},'sponsor');if(cue.colour)await change({action:'cue-colour',id:copy.id,colour:cue.colour},'sponsor');}
 const images=original.cues.filter(c=>c.kind==='image');
 for(const item of plan){
  const group=await create({action:'group-add',name:item.label});await change({action:'cue-colour',id:group.id,colour:item.colour});
  await change({action:'update',id:group.id,data:{notes:item.notes,crescat:{number:item.number,...item.source}},updateLive:false});
  for(const block of item.blocks){
   if(block.type==='super'){
    const cue=await create({action:'add',templateId:block.lines.length===1?one.id:two.id,name:'SUPER · '+block.lines[0],data:{line1:block.lines[0],...(block.lines.length===2?{line2:block.lines[1]}:{})}});
    await change({action:'cue-colour',id:cue.id,colour:'#339E4E'});
   }else if(block.type==='stk'){
    const name=block.lines.join('\n'),existing=/Hengjo/i.test(name)?images.find(c=>/Hengjo/i.test(c.name)):/alle sponsorer/i.test(name)?images.find(c=>/Alle sponsorer/i.test(c.name)):null;
    const cue=await create({action:'special-add',kind:'image',name,assetId:existing?.assetId||null,useBackground:Boolean(existing?.useBackground)});await change({action:'cue-colour',id:cue.id,colour:'#3E75E8'});
   }else if(block.type==='lyrics')await create({action:'song-add',name:block.name,slides});
  }
 }
 const cues=list(state,'graphics'),supers=cues.filter(c=>c.templateId&&c.kind!=='lyrics');
 assert.equal(cues.filter(c=>c.kind==='group').length,35);assert.equal(supers.length,31);assert.ok(supers.every(c=>c.colour==='#339E4E'));
 assert.equal(cues.filter(c=>c.kind==='image').length,3);assert.equal(cues.filter(c=>c.kind==='lyrics').length,1);
 assert.deepEqual(cues.find(c=>c.kind==='lyrics').slides.map(s=>s.text.split('\n').length),Array.from({length:12},(_,i)=>i%2?1:2));
 assert.deepEqual(state.projects.find(p=>p.id===project.id).rundowns.find(r=>r.id===original.id),original);
 await change({action:'select',id:supers[0].id});
 return {state,show};
}
(async()=>{
 const dry=process.argv.includes('--dry-run');let source,apply;
 if(dry){source=JSON.parse(fs.readFileSync('artifacts/crescat/before-import-state.json'));const simulated=restore(persisted(source));apply=async input=>{command(simulated,input);return structuredClone(simulated);};}
 else{source=await(await fetch('http://127.0.0.1:3100/api/state')).json();fs.writeFileSync('artifacts/crescat/before-import-live.json',JSON.stringify(source,null,2));apply=async input=>{const r=await fetch('http://127.0.0.1:3100/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}),s=await r.json();if(!r.ok)throw Error(JSON.stringify({input,error:s.error}));return s;};}
 const {state,show}=await build(source,apply);fs.writeFileSync(`artifacts/crescat/${dry?'dry-run':'imported'}-state.json`,JSON.stringify(state,null,2));console.log(JSON.stringify({result:'PASS',dryRun:dry,show,groups:35,supers:31,images:3,lyricSlides:12}));
})().catch(error=>{console.error(error);process.exitCode=1;});

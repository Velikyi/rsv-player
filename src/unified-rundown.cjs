const {randomUUID}=require('node:crypto');
function unifyRundown(r){
 if(r.unified&&!r.sponsorCues)return r;
 const legacy=r.sponsorCues||[];const ids=new Set(r.cues.map(c=>c.id));
 const grouped=r.cues.some(c=>c.kind==='group'&&/^0?1\s*[-–]/.test(c.name));
 const buckets=new Map();
 for(const cue of legacy){
  if(ids.has(cue.id))continue;ids.add(cue.id);
  if(cue.kind==='empty')cue.outputScope='media';
  let number;
  if(/ETTER KONSERT/i.test(cue.name))number=35;
  else if(cue.kind==='empty'||/Logo.*før konsert/i.test(cue.name)){number=4;if(cue.kind==='sponsor'&&cue.sponsorMode==='logo')cue.sponsorFinal=true;}
  else if(/VOG/i.test(cue.name))number=2;
  else if(cue.sponsorMode==='slides')number=3;
  else number=1;
  if(!buckets.has(number))buckets.set(number,[]);buckets.get(number).push(cue);
 }
 if(grouped){
  const out=[];
  for(const cue of r.cues){out.push(cue);if(cue.kind==='group'){const number=Number(/^(\d+)/.exec(cue.name)?.[1]);if(buckets.has(number)){out.push(...buckets.get(number));buckets.delete(number);}}}
  for(const cues of buckets.values())out.push(...cues);r.cues=out;
 }else if(legacy.some(c=>!r.cues.some(old=>old.id===c.id))){
  r.cues.push({id:randomUUID(),kind:'group',name:'Sponsorvegg',data:{}},...legacy.filter(c=>!r.cues.some(old=>old.id===c.id)));
 }
 // All remaining EMPTY blocks affect VB / STK; GFX has its own Clear control.
 for(const cue of r.cues)if(cue.kind==='empty'&&!cue.outputScope)cue.outputScope='media';
 delete r.sponsorCues;delete r.sponsorSelectedId;r.unified=true;return r;
}
function sponsorLocked(state){return Boolean(state.sponsorLock?.locked&&state.mediaSession?.kind==='sponsor'&&state.mediaSession.mode!=='empty');}
function protectSponsor(state,input){
 if(!sponsorLocked(state))return;
 const fail=()=>{throw Error('Sponsorvegg is locked. Press the lock icon to override.');};
 if(input.action==='clear'&&input.lane!=='graphics'&&input.disableLock!==true)fail();
 const cue=state.projects.flatMap(p=>p.rundowns).flatMap(r=>[...r.cues,...(r.sponsorCues||[])]).find(c=>c.id===input.id);
 if(input.action==='stop'&&input.id===state.mediaSession.cueId)fail();
 if(input.action==='configure'){
  const old=state.channels.find(c=>c.id===2),next=input.channels?.find(c=>c.id===2);
  if(JSON.stringify(old)!==JSON.stringify(next))fail();
 }
}
module.exports={unifyRundown,sponsorLocked,protectSponsor};

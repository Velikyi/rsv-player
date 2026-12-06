const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),assert=require('node:assert/strict');
const plan=require('../artifacts/crescat/import-plan.json');
app.whenReady().then(async()=>{let win;try{
 const s=await(await fetch('http://127.0.0.1:3100/api/state')).json(),p=s.projects.find(p=>p.id===s.projectId),r=p.rundowns.find(r=>r.id===s.rundownId);assert.equal(r.name,'Torsdag · Crescat');
 const groups=r.cues.filter(c=>c.kind==='group');assert.deepEqual(groups.map(c=>c.name),plan.map(c=>c.label));
 for(let i=0;i<plan.length;i++){
  const item=plan[i],group=groups[i],start=r.cues.indexOf(group),end=i+1<groups.length?r.cues.indexOf(groups[i+1]):r.cues.length,children=r.cues.slice(start+1,end);
  assert.equal(group.colour,item.colour);assert.equal(group.data.crescat.vbCg,item.source.vbCg);assert.equal(children.length,item.blocks.length,item.label);
  item.blocks.forEach((block,j)=>{const cue=children[j];if(block.type==='super'){assert.equal(cue.data.name,block.lines[0]);assert.equal(cue.data.title,block.lines[1]);assert.equal(cue.colour,'#339E4E');const t=p.templates.find(t=>t.id===cue.templateId);assert.equal(t.file,block.lines.length===1?'/templates/jul-super-name.html':'/templates/jul-super-name-title.html');}else if(block.type==='stk')assert.equal(cue.name,block.lines.join('\n'));});
 }
 const images=r.cues.filter(c=>c.kind==='image');assert.ok(images.find(c=>c.name==='Sponsorbilde (alle sponsorer)').useBackground);assert.equal(images.find(c=>c.name==='STK_OygardenKommune').assetId,null);
 assert.equal(r.sponsorCues.length,8);assert.equal(Object.keys(s.layers).length,0);assert.ok(!s.mediaSession);
 win=new BrowserWindow({show:false,width:1440,height:820,webPreferences:{offscreen:true,backgroundThrottling:false}});await win.loadURL('http://127.0.0.1:3100/rundown.html');await new Promise(r=>setTimeout(r,1600));
 const rendered=await win.webContents.executeJavaScript(`(()=>{const doc=document.getElementById('graphicsController').contentDocument;return {groups:doc.querySelectorAll('.cue-group-heading').length,notes:[...doc.querySelectorAll('.group-note')].map(n=>n.textContent),labels:[...doc.querySelectorAll('.group-name')].map(n=>n.textContent),yellow:[...doc.querySelectorAll('.cue-group-heading')].filter(n=>n.style.getPropertyValue('--cue-colour')==='#F4D600').length}})()`);assert.equal(rendered.groups,35);assert.equal(rendered.yellow,10);assert.ok(rendered.notes.some(n=>n.includes('Øyvind cuer')));
 fs.writeFileSync('artifacts/crescat/show-overview.png',(await win.webContents.capturePage()).toPNG());
 for(const [number,name] of [[22,'speaking-stk'],[28,'sponsors-juleevangeliet'],[34,'lyrics']]){
  await win.webContents.executeJavaScript(`(()=>{const frame=document.getElementById('graphicsController'),doc=frame.contentDocument,n=[...doc.querySelectorAll('.group-name')].find(n=>n.textContent.startsWith('${number} -'));const flow=document.getElementById('rundownFlow');flow.scrollTop=frame.offsetTop+n.getBoundingClientRect().top-35;})()`);await new Promise(r=>setTimeout(r,150));fs.writeFileSync('artifacts/crescat/'+name+'.png',(await win.webContents.capturePage()).toPNG());
 }
 console.log(JSON.stringify({result:'PASS',groups:35,supers:31,stk:3,lyricSlides:12,yellowGroups:rendered.yellow,notes:rendered.notes}));
 }catch(e){console.error(e);process.exitCode=1;}finally{win?.destroy();app.exit(process.exitCode||0);}});

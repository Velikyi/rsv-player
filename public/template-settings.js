let state,files=[],newTemplate=false;const projectId=new URLSearchParams(location.search).get('project');const $=id=>document.getElementById(id);
function options(select,items,value){select.replaceChildren(...items.map(([id,name])=>{const o=document.createElement('option');o.value=id;o.textContent=name;return o;}));select.value=value;}
async function send(input){const r=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});const d=await r.json();if(!r.ok)throw new Error(d.error);state=d;return d;}
function render(selected){const project=state.projects.find(p=>p.id===projectId);$('projectName').textContent=`${project.name} — Project settings`;$('back').href=`projects.html?project=${encodeURIComponent(projectId)}`;options($('templateSelect'),project.templates.map(t=>[t.id,t.name]),selected||project.templates[0]?.id);newTemplate=!project.templates.length;loadTemplate();renderLogo();}
function loadTemplate(){const project=state.projects.find(p=>p.id===projectId),t=newTemplate?{name:'New template',file:files[0],layer:state.channels[0].layers[0],fields:{text:'Your text'}}:project.templates.find(t=>t.id===$('templateSelect').value);if(!t)return;$('templateName').value=t.name;$('templateKind').value=t.kind==='lyrics'||t.file==='/templates/lyrics.html'?'lyrics':'graphic';options($('templateFile'),files.map(f=>[f,f]),t.file);options($('templateLayer'),state.channels[0].layers.map(l=>[String(l),`Layer ${l}`]),String(t.layer));$('templateFields').value=JSON.stringify(t.fields,null,2);}
$('templateSelect').onchange=()=>{newTemplate=false;loadTemplate();};$('register').onclick=()=>{newTemplate=true;loadTemplate();};
$('templateForm').onsubmit=async e=>{e.preventDefault();try{await send({action:'project-select',id:projectId});const id=newTemplate?undefined:$('templateSelect').value;await send({action:'template-save',template:{id,kind:$('templateKind').value,name:$('templateName').value,file:$('templateFile').value,channel:1,layer:Number($('templateLayer').value),fields:JSON.parse($('templateFields').value)}});newTemplate=false;$('message').textContent='Project template settings saved.';render(id);}catch(error){$('message').textContent=error.message;}};
Promise.all([fetch('/api/state').then(r=>r.json()),fetch('/api/templates').then(r=>r.json())]).then(values=>{[state,files]=values;if(!state.projects.some(p=>p.id===projectId))throw new Error('Select a project first.');render();}).catch(e=>{$('message').textContent=e.message;});

async function renderLogo(){
 const project=state.projects.find(p=>p.id===projectId),image=$('logoPreview');image.hidden=true;$('logoEmpty').hidden=false;$('removeLogo').disabled=!project.logoAssetId;
 if(!project.logoAssetId)return;try{const assets=await(await fetch('/api/media')).json(),asset=assets[project.logoAssetId];if(asset?.status==='ready'){image.src=asset.url;image.hidden=false;$('logoEmpty').hidden=true;}}catch{}
}
$('chooseLogo').onclick=()=>$('logoFile').click();
$('removeLogo').onclick=async()=>{try{await send({action:'project-logo',projectId,assetId:null});await renderLogo();$('message').textContent='Project logo removed.';}catch(error){$('message').textContent=error.message;}};
$('logoFile').onchange=async()=>{
 const file=$('logoFile').files[0];if(!file)return;$('chooseLogo').disabled=true;$('message').textContent='Uploading project logo…';
 try{
  const response=await fetch('/api/media/upload?name='+encodeURIComponent(file.name),{method:'POST',body:file});let asset=await response.json();if(!response.ok)throw Error(asset.error);
  const deadline=Date.now()+60000;while(asset.status!=='ready'&&asset.status!=='error'&&Date.now()<deadline){await new Promise(r=>setTimeout(r,300));asset=(await(await fetch('/api/media')).json())[asset.id]||asset;}
  if(asset.status!=='ready'||asset.kind!=='image')throw Error(asset.error||'Choose a ready image for the project logo');
  await send({action:'project-logo',projectId,assetId:asset.id});await renderLogo();$('message').textContent='Project logo saved.';
 }catch(error){$('message').textContent=error.message;}finally{$('chooseLogo').disabled=false;$('logoFile').value='';}
};

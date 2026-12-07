const $=id=>document.getElementById(id);let state;const projectId=new URLSearchParams(location.search).get('project');
async function send(input){const r=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});const d=await r.json();if(!r.ok)throw new Error(d.error);state=d;return d;}
function render(){const project=state.projects.find(p=>p.id===projectId);if(projectId&&!project){$('message').textContent='Project not found';return;}
 $('exportProject').hidden=!project;$('importProject').hidden=Boolean(project);
 $('libraryTitle').textContent=project?project.name:'Projects';$('libraryHint').textContent=project?'Choose a show to open its controller. Each show contains one rundown with independent graphics and sponsor playback.':'Choose a project, then a show to open the controller.';$('create').textContent=project?'+ New show':'+ New project';$('library').replaceChildren();
 if(project){const back=document.createElement('a');back.href='/';back.textContent='← All projects';$('library').append(back);const settings=document.createElement('a');settings.href=`template-settings.html?project=${encodeURIComponent(project.id)}#templates`;settings.textContent='Project settings ↗';settings.style.marginLeft='24px';$('library').append(settings);}
 const items=project?project.rundowns:state.projects;
 for(const item of items){const card=document.createElement('button');card.className='library-card';const name=document.createElement('strong');name.textContent=item.name;const count=document.createElement('span');count.textContent=project?`${item.cues.filter(c=>c.kind!=='group').length} cues · Open show →`:`${item.rundowns.length} show(s) · ${item.templates.length} templates →`;card.append(name,count);card.onclick=async()=>{try{if(project){await send({action:'project-select',id:project.id});await send({action:'rundown-select',id:item.id});location.href='rundown.html';}else location.href=`projects.html?project=${encodeURIComponent(item.id)}`;}catch(e){$('message').textContent=e.message;}};$('library').append(card);}
}
$('create').onclick=()=>{$('dialogTitle').textContent=projectId?'New show':'New project';$('name').value='';$('nameDialog').showModal();};
$('importProject').onclick=()=>$('importFile').click();
$('exportProject').onclick=()=>{
 const project=state?.projects.find(p=>p.id===projectId);if(!project)return;
 $('message').textContent='Building project bundle… large projects can take a minute.';
 const link=document.createElement('a');link.href=`/api/project/export?projectId=${encodeURIComponent(projectId)}`;link.download='';document.body.append(link);link.click();link.remove();
};
$('importFile').onchange=()=>{
 const file=$('importFile').files[0];if(!file)return;
 if(!confirm('Import this project and make it active? The live outputs will be cleared.')){$('importFile').value='';return;}
 const buttons=[...document.querySelectorAll('.toolbar-actions button')];
 const setBusy=busy=>buttons.forEach(button=>button.disabled=busy);
 setBusy(true);$('message').textContent='Importing project…';
 const xhr=new XMLHttpRequest();xhr.open('POST',`/api/project/import?name=${encodeURIComponent(file.name)}`);xhr.setRequestHeader('Content-Type','application/zip');
 xhr.upload.onprogress=event=>{if(event.lengthComputable)$('message').textContent=`Uploading project… ${Math.round(event.loaded/event.total*100)}%`;};
 xhr.upload.onload=()=>{$('message').textContent='Installing project and media…';};
 xhr.onload=()=>{
  let result;try{result=JSON.parse(xhr.responseText);}catch{result={error:'Import failed'};}
  if(xhr.status<200||xhr.status>=300){$('message').textContent=result.error||`Import failed (${xhr.status})`;setBusy(false);$('importFile').value='';return;}
  $('message').textContent=`Imported ${result.name}. Opening…`;
  location.href=`projects.html?project=${encodeURIComponent(result.projectId)}`;
 };
 xhr.onerror=()=>{$('message').textContent='Import failed: connection lost';setBusy(false);$('importFile').value='';};
 xhr.send(file);
};$('cancel').onclick=()=>$('nameDialog').close();$('nameForm').onsubmit=async e=>{e.preventDefault();try{if(projectId)await send({action:'project-select',id:projectId});await send({action:projectId?'rundown-add':'project-add',name:$('name').value});$('nameDialog').close();render();}catch(error){$('message').textContent=error.message;}};
fetch('/api/state').then(r=>r.json()).then(d=>{state=d;render();});

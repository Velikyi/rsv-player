function renderGroupHeading(cue,index){
 const end=state.rundown.findIndex((c,i)=>i>index&&c.kind==='group'),count=(end<0?state.rundown.length:end)-index-1;
 const first=state.rundown.slice(index+1,end<0?state.rundown.length:end).find(c=>c.kind!=='group'&&!c.floated);
 const shell=el('div',undefined,'cue-shell cue-group-shell'),rail=el('div',undefined,'cue-rail'),card=el('div',undefined,'cue-group-heading');shell.dataset.cueId=cue.id;
 const title=el('span',cue.name,'group-name');title.title=cue.name;editable(title,()=>{if(title.textContent.trim()&&title.textContent!==cue.name)send({action:'edit',id:cue.id,name:title.textContent.trim()});});
 if(cue.colour){card.style.setProperty('--cue-colour',cue.colour);card.classList.add('colour-coded');}
 card.append(cueColourButton(cue,card),title,el('span',`${count} cue${count===1?'':'s'}`,'group-count'));
 if(mode==='run'&&first){
  card.classList.add('group-activate');card.title=`Activate ${first.name}`;
  card.onclick=e=>{if(e.target.closest('button,input,select,textarea,[contenteditable=true]'))return;if(first.kind==='lyrics'){expandedSongs.add(first.id);if(state.selectedId!==first.id)send({action:'select',id:first.id});else render();}else send({action:'trigger',id:first.id});};
 }
 {const notes=cue.data?.notes||'';card.classList.add('has-notes');const note=el('span',notes,'group-note');note.title=notes;note.dataset.placeholder='Add description';note.setAttribute('aria-label',`Description for ${cue.name}`);editable(note,()=>{if(note.textContent!==notes)send({action:'update',id:cue.id,data:{notes:note.textContent},updateLive:false});});card.insertBefore(note,card.querySelector('.group-count'));}
 const remove=el('button',undefined,'cue-delete'+(deleteConfirmation===cue.id?' confirm':''));remove.type='button';remove.disabled=mode!=='edit';remove.dataset.cueName=cue.name;remove.title='Remove group heading; keeps its cues';remove.setAttribute('aria-label',deleteConfirmation===cue.id?`Confirm delete ${cue.name}`:`Remove ${cue.name}`);
 remove.onclick=e=>{e.stopPropagation();if(deleteConfirmation===cue.id){deleteConfirmation=null;send({action:'delete',id:cue.id});}else{cancelDeleteConfirmation();deleteConfirmation=cue.id;remove.classList.add('confirm');remove.setAttribute('aria-label',`Confirm delete ${cue.name}`);}};
 const grip=el('button',undefined,'cue-grip');grip.type='button';grip.disabled=mode!=='edit';grip.setAttribute('aria-label',`Reorder group ${cue.name}`);grip.title='Move group and its cues';
 grip.onkeydown=e=>{if(mode==='edit'&&['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();e.stopPropagation();send({action:'move',id:cue.id,offset:e.key==='ArrowUp'?-1:1});}};
 makeCueSortable(grip,shell,{id:cue.id,onStart:()=>{cancelDeleteConfirmation();dragCue=cue.id;},onFinish:()=>dragCue=null,onDrop:target=>send({action:'move',id:cue.id,...target})});
 rail.append(remove,grip,cueReviewButton(cue,card));shell.append(rail,card);$('cues').append(shell);
}

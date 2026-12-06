const expandedSongs=new Set(),lyricLayoutTimers=new Map();
let lastSongSelection;
function renderSong(cue,card,active){
 card.classList.add('cue-song');
 if(state.selectedId===cue.id&&lastSongSelection!==cue.id)expandedSongs.add(cue.id);
 const toggle=el('button',expandedSongs.has(cue.id)?'▾':'▸','song-toggle');toggle.type='button';
 toggle.setAttribute('aria-expanded',String(expandedSongs.has(cue.id)));toggle.setAttribute('aria-label',`Lyrics slides for ${cue.name}`);toggle.onclick=e=>{e.stopPropagation();expandedSongs.has(cue.id)?expandedSongs.delete(cue.id):expandedSongs.add(cue.id);render();};
 const top=card.querySelector('.cue-top');top.insertBefore(toggle,top.children[1]);top.insertBefore(lyricLayoutControls(cue),top.querySelector('.template-name,.cue-template-select'));
 if(!expandedSongs.has(cue.id))return;
 const wrap=el('div',undefined,'song-slides-wrap'),slides=el('div',undefined,'song-slides');
 cue.slides.forEach((slide,index)=>{
 const shell=el('div',undefined,'lyric-shell'),row=el('div',undefined,`lyric-slide ${state.selectedId===cue.id&&cue.slideIndex===index?'selected':''} ${active?.slideIndex===index?'live':''}`);shell.dataset.slideIndex=index;shell.dataset.cueId=String(index);row.tabIndex=0;row.setAttribute('aria-label',`Slide ${index+1}`);
 const field=el('span',slide.text,'field-value lyric-text');field.dataset.key='text';field.contentEditable=mode==='edit'?'plaintext-only':'false';field.spellcheck=false;
 field.onfocus=()=>{if(mode==='edit'){publishPreview(cue,{text:slide.text});send({action:'lyric-slide',id:cue.id,index,play:false});}};
 field.oninput=()=>publishPreview(cue,{text:field.innerText});
 field.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'&&field.innerText.split('\n').length>=2)e.preventDefault();};
 field.onblur=()=>{if(mode!=='edit')return;const latest=state.rundown.find(c=>c.id===cue.id);if(!latest?.slides[index])return;const text=field.innerText.replace(/\r/g,'');if(text===latest.slides[index].text)return;send({action:'song-save',id:cue.id,slides:latest.slides.map((s,i)=>i===index?{text}:s)});};
 row.append(el('span',String(index+1).padStart(2,'0'),'cue-number'),field);
 row.onclick=e=>{e.stopPropagation();if(mode==='run')send({action:'lyric-slide',id:cue.id,index,play:true});else if(e.target!==field)send({action:'lyric-slide',id:cue.id,index,play:false});};row.onkeydown=e=>{if(mode==='run'&&e.key==='Enter'){e.preventDefault();e.stopPropagation();send({action:'lyric-slide',id:cue.id,index,play:true});}};
 const remove=el('button',undefined,'cue-delete');remove.type='button';remove.dataset.cueName=`slide ${index+1}`;remove.setAttribute('aria-label',`Remove slide ${index+1}`);remove.disabled=mode!=='edit'||cue.slides.length===1;
 remove.onclick=e=>{e.stopPropagation();if(remove.classList.contains('confirm'))send({action:'song-slide-delete',id:cue.id,index});else{cancelDeleteConfirmation();deleteConfirmation=`${cue.id}:${index}`;remove.classList.add('confirm');remove.setAttribute('aria-label',`Confirm delete slide ${index+1}`);}};
 const rail=el('div',undefined,'cue-rail'),grip=el('button',undefined,'cue-grip');grip.type='button';grip.disabled=mode!=='edit';grip.setAttribute('aria-label',`Reorder slide ${index+1}`);grip.onkeydown=e=>{if(mode==='edit'&&['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();e.stopPropagation();send({action:'song-slide-move',id:cue.id,index,offset:e.key==='ArrowUp'?-1:1});}};
 makeCueSortable(grip,shell,{id:String(index),onStart:()=>{cancelDeleteConfirmation();dragCue=cue.id;},onFinish:()=>{dragCue=null;},onDrop:target=>send({action:'song-slide-move',id:cue.id,index,...target})});
 rail.append(remove,grip);shell.append(rail,row);slides.append(shell);
 });wrap.append(slides);
 function plus(index,cls){const button=el('button','+',`cue-add ${cls||''}`);button.type='button';button.setAttribute('aria-label',`Add lyric slide ${index+1}`);button.onclick=e=>{e.stopPropagation();send({action:'song-slide-add',id:cue.id,index});};return button;}
 if(mode==='edit'){
  const insertion=plus(0,'insertion-add');insertion.hidden=true;wrap.append(insertion);let insertionIndex=0;
  insertion.onclick=e=>{e.stopPropagation();send({action:'song-slide-add',id:cue.id,index:insertionIndex});};
  wrap.onpointermove=e=>{e.stopPropagation();if(e.target===insertion)return;const children=[...slides.children];let anchor;for(let i=1;i<children.length;i++){const previous=children[i-1].getBoundingClientRect(),next=children[i].getBoundingClientRect();if(e.clientY>=previous.bottom&&e.clientY<=next.top){anchor=children[i];break;}}if(!anchor){insertion.hidden=true;return;}insertionIndex=Number(anchor.dataset.slideIndex);insertion.style.top=`${anchor.getBoundingClientRect().top-wrap.getBoundingClientRect().top-4}px`;insertion.hidden=false;};wrap.onpointerleave=()=>{insertion.hidden=true;};
  const footer=el('div',undefined,'cue-add-row');footer.append(plus(cue.slides.length));wrap.append(footer);
 }
 card.append(wrap);
}

function lyricLayoutControls(cue){
 const controls=el('div',undefined,'lyric-layout-controls');controls.setAttribute('aria-label','Lyrics layout');controls.onclick=e=>e.stopPropagation();controls.onfocusin=()=>{if(mode==='edit')focusCue(cue);};
 controls.onfocusout=()=>setTimeout(()=>{if(!document.activeElement?.closest('.lyric-layout-controls'))render();},0);
 for(const [key,title,min,max,fallback]of [['fontSize','Text size',24,160,64],['lift','Lift',0,800,120]]){
  const label=el('label'),caption=el('span',title),slider=el('input'),number=el('input');slider.type='range';number.type='number';
  for(const input of [slider,number]){input.min=min;input.max=max;input.step=1;input.value=cue.data?.[key]??fallback;input.setAttribute('aria-label',`${title} ${input===slider?'slider':'value'} for ${cue.name}`);input.title=key==='lift'?'Pixels above the bottom of the output; higher values move lyrics up':'Text size in output pixels';}
  function update(input,commit=false){let value=Number(input.value);if(input.value===''||!Number.isFinite(value))return;if(commit)value=Math.max(min,Math.min(max,value));if(value<min||value>max)return;slider.value=number.value=String(value);cue.data={...cue.data,[key]:value};if(mode==='edit')publishPreview(cue);const updateLive=mode!=='edit',timerKey=cue.id+':'+key;clearTimeout(lyricLayoutTimers.get(timerKey));lyricLayoutTimers.set(timerKey,setTimeout(()=>{lyricLayoutTimers.delete(timerKey);send({action:'update',id:cue.id,data:{[key]:value},updateLive});},100));}
  slider.oninput=()=>update(slider);number.oninput=()=>update(number);number.onchange=()=>update(number,true);
  label.append(caption,slider,number);controls.append(label);
 }
 return controls;
}

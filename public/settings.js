let state,hardware={devices:[],outputs:{}},audio={devices:[]};
const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
function options(select,items,value){select.replaceChildren(...items.map(([id,name])=>new Option(name,id)));select.value=value;}
function field(form,label,id,choices,value){const l=el('label',label),s=el('select');s.id=id;options(s,choices,value);l.append(s);form.append(l);return s;}
function hardwareChoices(c){const choices=[['','Select connected hardware…'],...hardware.devices.map(d=>[d.id,d.name])];if(c.device&&!hardware.devices.some(d=>d.id===c.device))choices.push([c.device,`MISSING: ${c.deviceName||c.device}`]);return choices;}
function monitorChoices(c){const choices=[['off','Off'],['default','System default audio output'],...audio.devices.map(d=>[d.id,d.name])];if(c.monitorDevice&&!['off','default'].includes(c.monitorDevice)&&!audio.devices.some(d=>d.id===c.monitorDevice))choices.push([c.monitorDevice,`MISSING: ${c.monitorDeviceName||c.monitorDevice}`]);return choices;}
function render(onlyId){for(const c of state.channels.filter(c=>!onlyId||c.id===onlyId)){
 let card=$(`output-${c.id}`);if(!card){card=el('section',undefined,'panel output-card');card.id=`output-${c.id}`;$('outputs').append(card);}card.replaceChildren();
 const media=c.id===2;card.append(el('h2',media?'VB / STK':'Graphics · supers & lyrics'),el('p',media?'Full-frame video and audio · UltraStudio Monitor 3G':'Transparent graphics · UltraStudio HD Mini key/fill','hint'));
 const status=el('p',undefined,'output-status');status.dataset.outputStatus=c.id;card.append(status);const form=el('form');card.append(form);
 field(form,'Output driver',`driver-${c.id}`,[['blackmagic','Blackmagic Desktop Video'],['browser','Preview only']],c.driver);
 field(form,'Connected hardware',`device-${c.id}`,hardwareChoices(c),c.device||'');
 field(form,'Video resolution / framerate',`mode-${c.id}`,['1080p50','1080p25','1080p5994','720p50'].map(v=>[v,v]),c.mode);
 if(!media){field(form,'Output mode','graphics-mode',[['key-fill','SDI key / fill'],['auto','Automatic key/fill when supported'],['fill-only','Fill only · HDMI testing']],c.outputMode||'key-fill');const advanced=el('details'),summary=el('summary','Advanced graphics');advanced.append(summary);form.append(advanced);field(advanced,'Fill alpha convention','graphics-alpha',[['straight','Straight fill'],['premultiplied','Premultiplied fill']],c.alpha||'straight');const l=el('label','Graphics layers'),input=el('input');input.id='graphics-layers';input.value=c.layers.join(', ');l.append(input);advanced.append(l);}
 else{
  card.dataset.audioOutput='sdi-1-2';form.append(el('div','Embedded audio → selected video device · SDI channels 1/2 · stereo, 48 kHz. Unity gain: the normalized −23 LUFS files pass straight through.','audio-unity'));
  const block=el('div',undefined,'monitor-block');form.append(block);block.append(el('strong','Local audio monitoring'));
  const monitor=field(block,'Listen on','monitor-device',monitorChoices(c),c.monitorDevice||'off');
  const l=el('label','Monitoring volume only'),row=el('div',undefined,'monitor-slider'),slider=el('input'),value=el('output');slider.id='monitor-volume';slider.type='range';slider.min=0;slider.max=100;slider.value=Math.round((c.monitorVolume??1)*100);value.textContent=slider.value+'%';slider.disabled=monitor.value==='off';slider.oninput=()=>value.textContent=slider.value+'%';monitor.onchange=()=>slider.disabled=monitor.value==='off';row.append(slider,value);l.append(row);block.append(l,el('p','Monitoring is a separate listening feed. It does not alter the embedded SDI audio level.','hint'));
 }
 form.append(el('p','Saving restarts only this output. The other output keeps running.','hint'));const button=el('button','Save '+(media?'VB / STK':'graphics')+' settings');button.type='submit';form.append(button);
 form.onsubmit=async e=>{e.preventDefault();button.disabled=true;try{
  const deviceId=$(`device-${c.id}`).value,d=hardware.devices.find(d=>d.id===deviceId);const next={...state.channels.find(x=>x.id===c.id),driver:$(`driver-${c.id}`).value,device:deviceId,deviceName:d?.name||c.deviceName||deviceId,mode:$(`mode-${c.id}`).value};
  if(media){const m=$('monitor-device').value;Object.assign(next,{outputMode:'fill-only',audioEnabled:true,monitorDevice:m,monitorDeviceName:audio.devices.find(d=>d.id===m)?.name||c.monitorDeviceName||m,monitorVolume:Number($('monitor-volume').value)/100});}
  else Object.assign(next,{outputMode:$('graphics-mode').value,alpha:$('graphics-alpha').value,layers:$('graphics-layers').value.split(',').map(v=>Number(v.trim()))});
  const channels=state.channels.map(old=>old.id===c.id?next:old),r=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'configure',channels})}),body=await r.json();if(!r.ok)throw Error(body.error);state=body;$('message').textContent=(media?'VB / STK':'Graphics')+' settings saved.';render(c.id);await updateStatus();
 }catch(error){$('message').textContent=error.message;}finally{button.disabled=false;}};
 }paintStatus();}
function paintStatus(){for(const n of document.querySelectorAll('[data-output-status]')){const id=Number(n.dataset.outputStatus),c=state.channels.find(c=>c.id===id),s=hardware.outputs?.[id];n.textContent=(c.driver==='browser'?'Preview only':s?.status||'Waiting for hardware')+(s?.error?' · '+s.error:'')+(s?.monitorError?' · Monitor: '+s.monitorError:'')+(s?.monitorStatus==='monitoring'?' · Local monitoring active':'');}}
async function updateStatus(){hardware=await(await fetch('/api/hardware')).json();paintStatus();}
async function refresh(){[hardware,audio]=await Promise.all([fetch('/api/hardware').then(r=>r.json()),fetch('/api/audio-devices').then(r=>r.json())]);$('hardwareStatus').textContent=hardware.nativeHost?`Desktop Video: ${hardware.devices?.length||0} connected device(s) · ${audio.devices?.length||0} local audio output(s)`:'Start the native host to select Desktop Video and monitoring devices.';if(state)render();}
$('refreshHardware').onclick=()=>refresh().catch(e=>$('message').textContent=e.message);
(async()=>{state=await(await fetch('/api/state')).json();await refresh();})().catch(e=>$('message').textContent=e.message);
setInterval(()=>{if(state)updateStatus().catch(()=>{});},3000);

function sponsorOutput(){return{id:2,name:'VB / STK',role:'media',mode:'1080p50',driver:'browser',device:'',deviceName:'',outputMode:'fill-only',audioEnabled:true,monitorDevice:'off',monitorDeviceName:'',monitorVolume:1,layers:[]};}
function normalizeOutputs(channels){
 if(!Array.isArray(channels)||channels.length<1||channels.length>2||!channels.some(c=>c.id===1))throw Error('Configure graphics output 1 and sponsor output 2');
 const seen=new Set(),devices=new Set();const result=channels.map(value=>{
  const c=structuredClone(value);if(![1,2].includes(c.id)||seen.has(c.id))throw Error('Output IDs must be 1 (graphics) and 2 (sponsor), without duplicates');seen.add(c.id);
  if(!['1080p25','1080p50','1080p5994','720p50'].includes(c.mode))throw Error('Unsupported video mode');
  if(!['browser','blackmagic'].includes(c.driver))throw Error('Unknown output driver');
  if(c.outputMode!==undefined&&!['auto','key-fill','fill-only'].includes(c.outputMode))throw Error('Unknown output mode');
  if(c.id===2&&c.outputMode&&c.outputMode!=='fill-only')throw Error('VB / STK output is fill-only');
  if(c.id===2&&((c.monitorDevice!==undefined&&typeof c.monitorDevice!=='string')||(c.monitorVolume!==undefined&&(!Number.isFinite(c.monitorVolume)||c.monitorVolume<0||c.monitorVolume>1))))throw Error('Invalid monitoring device or volume');
  if(c.driver==='blackmagic'){if(typeof c.device!=='string'||!c.device)throw Error('Choose a Desktop Video device');if(devices.has(c.device))throw Error('Choose different hardware for graphics and sponsor outputs');devices.add(c.device);}
  if(!Array.isArray(c.layers)||c.id===1&&!c.layers.length||c.layers.some(l=>!Number.isInteger(l)||l<0||l>999))throw Error('Graphics layers must be integers from 0 to 999');
  return c.id===2?{...c,name:'VB / STK',role:'media',outputMode:'fill-only',audioEnabled:true,monitorDevice:c.monitorDevice||'off',monitorVolume:c.monitorVolume??1,layers:[]}:{...c,name:'Graphics',role:'graphics',audioEnabled:false};
 });
 if(!seen.has(2))result.push(sponsorOutput());return result.sort((a,b)=>a.id-b.id);
}
function outputURL(base,channel){return `${base}/output.html?channel=${channel.id}&view=${channel.id===2?'media':'graphics'}`;}
module.exports={sponsorOutput,normalizeOutputs,outputURL};

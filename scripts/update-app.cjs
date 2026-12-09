#!/usr/bin/env node
// Standalone packaged updater: runs with Electron's embedded Node, no npm required.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),net=require('node:net'),{execFileSync,spawn}=require('node:child_process');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function selectAppAssets(release,arch=process.arch){const name=`rsv-player-${String(release.tag_name).replace(/^v/,'')}-mac-${arch}.zip`,asset=release.assets?.find(a=>a.name===name),checksum=release.assets?.find(a=>a.name===name+'.sha256');if(!asset||!checksum)throw Error('This release has no complete app for '+arch);return{asset,checksum};}
async function download(url,file){const r=await fetch(url,{headers:{'User-Agent':'rsv-player'}});if(!r.ok)throw Error('Download failed ('+r.status+')');fs.writeFileSync(file,Buffer.from(await r.arrayBuffer()));}
async function portBusy(port){return new Promise(resolve=>{const socket=net.connect({host:'127.0.0.1',port});socket.on('connect',()=>{socket.destroy();resolve(true);});socket.on('error',()=>resolve(false));});}
async function main(){const args=Object.fromEntries(process.argv.slice(2).reduce((rows,value,index,array)=>index%2===0?[...rows,[value.replace(/^--/,''),array[index+1]]]:rows,[]));const target=path.resolve(args.app||'');if(!target.endsWith('.app')||!fs.existsSync(path.join(target,'Contents/Info.plist')))throw Error('Invalid installed app path');const data=path.resolve(args.data),log=message=>fs.appendFileSync(path.join(data,'update.log'),new Date().toISOString()+' '+message+'\n');
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'rsv-app-update-'));let staged,backup;
 try{
  const response=await fetch('https://api.github.com/repos/rongsv/rsv-player/releases/latest',{headers:{'User-Agent':'rsv-player'}});if(!response.ok)throw Error('Release check failed');const release=await response.json(),{asset,checksum}=selectAppAssets(release),zip=path.join(temp,asset.name),sum=zip+'.sha256';
  log('Downloading '+release.tag_name);await download(asset.browser_download_url,zip);await download(checksum.browser_download_url,sum);const expected=fs.readFileSync(sum,'utf8').trim().split(/\s+/)[0],actual=crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex');if(actual!==expected)throw Error('App checksum mismatch');
  const entries=execFileSync('/usr/bin/unzip',['-Z1',zip],{encoding:'utf8',maxBuffer:16*1024*1024}).split('\n');if(entries.some(p=>p.startsWith('/')||p.split('/').includes('..')))throw Error('Unsafe app archive');
  execFileSync('/usr/bin/ditto',['-x','-k',zip,temp]);const incoming=path.join(temp,'RSV Player.app');execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',incoming]);
  let port=3100;try{port=JSON.parse(fs.readFileSync(path.join(data,'settings.json'))).port||port;}catch{}
  const deadline=Date.now()+120000;while(await portBusy(port)){if(Date.now()>deadline)throw Error('App did not stop for update');await sleep(300);}
  staged=path.join(path.dirname(target),'.RSV Player.update-'+process.pid+'.app');fs.cpSync(incoming,staged,{recursive:true,verbatimSymlinks:true});
  backup=target+'.previous-'+Date.now();fs.renameSync(target,backup);try{fs.renameSync(staged,target);}catch(error){fs.renameSync(backup,target);throw error;}
  log('Installed '+release.tag_name+'; previous app: '+backup);spawn('/usr/bin/open',['-n',target],{detached:true,stdio:'ignore'}).unref();
 }catch(error){log('Update failed: '+error.message);spawn('/usr/bin/open',['-n',target],{detached:true,stdio:'ignore'}).unref();throw error;}finally{fs.rmSync(temp,{recursive:true,force:true});}
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={selectAppAssets};

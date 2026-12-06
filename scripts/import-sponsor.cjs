const fs=require('node:fs'),path=require('node:path');const {MediaLibrary}=require('../src/media/library.cjs');
const root=process.argv[2];if(!root)throw Error('Supply sponsor folder');
(async()=>{const library=new MediaLibrary();const files=fs.readdirSync(root);const result={};
 for(const [key,pattern]of [['logo',/LogoSplash\.png$/],['heading',/Overskrift2\.png$/],['background',/BG-LOOP\.mp4$/]]){const name=files.find(n=>pattern.test(n));if(name)result[key]=(await library.importFile(path.join(root,name),name,{background:key==='background'})).id;}
 result.slides=[];for(let i=1;i<=9;i++){const name=files.find(n=>new RegExp(`SponsVegg_${String(i).padStart(2,'0')}.*\\.png$`).test(n));if(name)result.slides.push((await library.importFile(path.join(root,name),name)).id);}
 result.videos=[];for(const name of fs.readdirSync(path.join(root,'VB')).filter(n=>/^ØJ26_VB-[1-5]_/.test(n))){result.videos.push((await library.importFile(path.join(root,'VB',name),name)).id);}
 result.music=[];for(const name of fs.readdirSync(path.join(root,'MX')).filter(n=>/\.(wav|mp3|m4a|aiff)$/i.test(n)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))){result.music.push((await library.importFile(path.join(root,'MX',name),name)).id);}
 fs.writeFileSync('.local/sponsor-import.json',JSON.stringify(result,null,2));console.log('Queued:',result);await library.queue;const errors=Object.values(library.assets).filter(a=>a.status==='error');console.log(JSON.stringify({ready:Object.values(library.assets).filter(a=>a.status==='ready').length,errors},null,2));if(errors.length)process.exitCode=1;
})();

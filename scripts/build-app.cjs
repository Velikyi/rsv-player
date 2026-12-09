#!/usr/bin/env node
// Build a self-contained Apple Silicon app. Project state and media are never copied.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
function run(bin,args,options={}){return execFileSync(bin,args,{encoding:'utf8',...options});}
function dependencies(file){return run('/usr/bin/otool',['-L',file]).split('\n').slice(1).map(line=>line.trim().split(' (')[0]).filter(Boolean);}
function bundleTools(out){
 const binDir=path.join(out,'bin'),libDir=path.join(out,'lib'),licenseDir=path.join(out,'licenses');for(const dir of [binDir,libDir,licenseDir])fs.mkdirSync(dir,{recursive:true});
 const seen=new Map(),prefixes=new Set();
 function copy(source,isBin=false){source=fs.realpathSync(source);if(seen.has(source))return seen.get(source);const destination=path.join(isBin?binDir:libDir,path.basename(source));if(fs.existsSync(destination))throw Error('Conflicting bundled library: '+destination);fs.copyFileSync(source,destination);fs.chmodSync(destination,0o755);seen.set(source,destination);
  const parts=source.split('/');const cellar=parts.indexOf('Cellar');if(cellar>=0)prefixes.add(parts.slice(0,cellar+3).join('/'));
  const changes=[];for(const dependency of dependencies(source)){
   if(dependency.startsWith('/System/')||dependency.startsWith('/usr/lib/'))continue;
   let resolved=dependency;if(dependency.startsWith('@loader_path/'))resolved=path.resolve(path.dirname(source),dependency.slice(13));
   if(dependency.startsWith('@rpath/')){const name=dependency.slice(7),candidates=[path.join(path.dirname(source),name),...run('/usr/bin/otool',['-l',source]).split('\n').map(line=>line.trim().match(/^path (.+) \(offset /)?.[1]).filter(Boolean).map(dir=>path.resolve(dir.replace('@loader_path',path.dirname(source)),name))];resolved=candidates.find(file=>fs.existsSync(file))||dependency;}
   if(!path.isAbsolute(resolved)||!fs.existsSync(resolved))throw Error('Cannot bundle library '+dependency+' for '+source);
   if(fs.realpathSync(resolved)===source)continue;
   const bundled=copy(resolved);changes.push('-change',dependency,isBin?'@loader_path/../lib/'+path.basename(bundled):'@loader_path/'+path.basename(bundled));
  }
  if(!isBin)changes.push('-id','@rpath/'+path.basename(destination));if(changes.length)run('/usr/bin/install_name_tool',[...changes,destination],{stdio:'pipe'});run('/usr/bin/codesign',['--force','--sign','-',destination],{stdio:'pipe'});return destination;
 }
 for(const tool of ['ffmpeg','ffprobe']){const source=run('/usr/bin/which',[tool]).trim();copy(source,true);}
 for(const prefix of prefixes){const target=path.join(licenseDir,path.basename(path.dirname(prefix))+'-'+path.basename(prefix));fs.mkdirSync(target,{recursive:true});for(const name of fs.readdirSync(prefix))if(/^(license|copying|notice|authors)/i.test(name)&&fs.statSync(path.join(prefix,name)).isFile())fs.copyFileSync(path.join(prefix,name),path.join(target,name));const brew=path.join(prefix,'.brew');if(fs.existsSync(brew))fs.cpSync(brew,path.join(target,'formula'),{recursive:true});}
 for(const target of seen.values())for(const dep of dependencies(target))if(dep.startsWith('/opt/')||dep.startsWith('/usr/local/'))throw Error('Unbundled dependency '+dep);
 for(const tool of ['ffmpeg','ffprobe'])run(path.join(binDir,tool),['-version'],{env:{PATH:'/usr/bin:/bin'},stdio:'pipe'});
 return{binaries:2,libraries:seen.size-2};
}
function buildApp(out=path.join(root,'dist')){
 if(process.platform!=='darwin'||process.arch!=='arm64')throw Error('Build this release on an Apple Silicon Mac');
 fs.mkdirSync(out,{recursive:true});const appPath=path.join(out,'RSV Player.app');if(fs.existsSync(appPath))throw Error('Build destination already exists: '+appPath);
 const runtime=path.join(root,'node_modules/electron/dist/RSV Player.app');if(!fs.existsSync(runtime))throw Error('Install and prepare Electron first');
 run('/bin/cp',['-cR',runtime,appPath]);
 const resources=path.join(appPath,'Contents/Resources'),code=path.join(resources,'app');fs.mkdirSync(code,{recursive:true});
 const files=run('git',['ls-files','-z'],{cwd:root}).split('\0').filter(Boolean);
 for(const file of files){if(file.startsWith('test/')||file.startsWith('.githooks/'))continue;if(!fs.existsSync(path.join(root,file))||!fs.statSync(path.join(root,file)).isFile())continue;const target=path.join(code,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(root,file),target);}
 // Include the runtime tree even if a local ignore rule hid nested code.
 fs.cpSync(path.join(root,'src'),path.join(code,'src'),{recursive:true});
 const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json')));pkg.main='src/packaged-main.cjs';fs.writeFileSync(path.join(code,'package.json'),JSON.stringify(pkg,null,2));
 fs.mkdirSync(path.join(code,'native/bin'),{recursive:true});fs.copyFileSync(path.join(root,'native/bin/html-player-decklink'),path.join(code,'native/bin/html-player-decklink'));fs.chmodSync(path.join(code,'native/bin/html-player-decklink'),0o755);
 const tools=bundleTools(path.join(resources,'tools'));
 for(const [key,value]of Object.entries({CFBundleShortVersionString:pkg.version,CFBundleVersion:pkg.version,LSMinimumSystemVersion:'13.0'}))run('/usr/bin/plutil',['-replace',key,'-string',value,path.join(appPath,'Contents/Info.plist')]);
 for(const name of ['LICENSE','LICENSES.chromium.html'])fs.copyFileSync(path.join(root,'node_modules/electron/dist',name),path.join(resources,name));
 run('/usr/bin/codesign',['--force','--deep','--sign','-',appPath],{stdio:'pipe'});run('/usr/bin/codesign',['--verify','--deep','--strict',appPath],{stdio:'pipe'});
 const archive=path.join(out,`rsv-player-${pkg.version}-mac-arm64.zip`);run('/usr/bin/ditto',['-c','-k','--sequesterRsrc','--keepParent',appPath,archive]);const digest=crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex');fs.writeFileSync(archive+'.sha256',digest+'  '+path.basename(archive)+'\n');
 const manifest={version:pkg.version,commit:run('git',['rev-parse','HEAD'],{cwd:root}).trim(),architecture:'arm64',minimumMacOS:'13.0',tools,projectDataIncluded:false};fs.writeFileSync(path.join(out,'app-manifest.json'),JSON.stringify(manifest,null,2));return{appPath,archive,...manifest};
}
if(require.main===module){try{console.log(JSON.stringify(buildApp(process.argv[2]?path.resolve(process.argv[2]):undefined),null,2));}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={bundleTools,buildApp,dependencies};

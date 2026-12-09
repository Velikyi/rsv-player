const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const packs=[['templates','templates'],['public-assets','assets']];
function exportProjectFiles(stage,publicRoot){const result={};for(const[folder,source]of packs){const from=path.join(publicRoot,source);if(!fs.existsSync(from))continue;fs.cpSync(from,path.join(stage,folder),{recursive:true,dereference:true});result[folder]=true;}return result;}
function importProjectFiles(stage,publicRoot){const stamp=Date.now()+'-'+process.pid;let copied=0;
 for(const[folder,target]of packs){const from=path.join(stage,folder);if(!fs.existsSync(from))continue;
  function visit(current,relative=''){for(const entry of fs.readdirSync(current,{withFileTypes:true})){if(entry.isSymbolicLink())throw Error('Project files must not contain symbolic links');const name=path.join(relative,entry.name),source=path.join(current,entry.name);if(entry.isDirectory())visit(source,name);else if(entry.isFile()){
   const destination=path.join(publicRoot,target,name);if(fs.existsSync(destination)){const equal=crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex')===crypto.createHash('sha256').update(fs.readFileSync(destination)).digest('hex');if(equal)continue;const backup=path.join(publicRoot,'..','.local','project-file-backups',stamp,target,name);fs.mkdirSync(path.dirname(backup),{recursive:true});fs.copyFileSync(destination,backup);}
   fs.mkdirSync(path.dirname(destination),{recursive:true});fs.copyFileSync(source,destination);copied++;
  }}}
  visit(from);
 }return copied;
}
module.exports={exportProjectFiles,importProjectFiles};

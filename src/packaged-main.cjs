// Writable projects/templates stay outside the signed application bundle.
const {app}=require('electron'),fs=require('node:fs'),path=require('node:path');
const source=path.resolve(__dirname,'..'),data=process.env.RSV_DATA_HOME||path.join(app.getPath('appData'),'html-player');
fs.mkdirSync(data,{recursive:true});process.env.RSV_DATA_HOME=data;
const web=path.join(data,'public');fs.mkdirSync(web,{recursive:true});
for(const entry of fs.readdirSync(path.join(source,'public'))){const target=path.join(web,entry);if(['templates','assets'].includes(entry)&&fs.existsSync(target))continue;fs.cpSync(path.join(source,'public',entry),target,{recursive:true});}
process.env.RSV_PUBLIC_ROOT=web;process.env.RSV_MEDIA_DIR=path.join(data,'media');
process.env.PATH=path.join(process.resourcesPath,'tools/bin')+':/usr/bin:/bin:/usr/sbin:/sbin';
process.chdir(data);
require('./main.cjs');

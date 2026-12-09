const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
function run(bin,args){return new Promise((resolve,reject)=>{const p=spawn(bin,args,{stdio:['ignore','pipe','pipe']});let out='',err='';p.stdout.on('data',b=>out+=b);p.stderr.on('data',b=>{err=(err+b).slice(-100000);});p.on('error',reject);p.on('exit',code=>code===0?resolve({out,err}):reject(Error(`${bin}: ${err.slice(-1500)}`)));});}
function loudnessJSON(stderr){const matches=[...stderr.matchAll(/\{\s*"input_i"[\s\S]*?\}/g)];if(!matches.length)throw Error('No loudness measurement returned');return JSON.parse(matches.at(-1)[0]);}
class MediaLibrary{
 constructor(root=path.resolve('.local/media')){this.root=root;fs.mkdirSync(root,{recursive:true});this.manifest=path.join(root,'library.json');this.assets=fs.existsSync(this.manifest)?JSON.parse(fs.readFileSync(this.manifest)):{};this.queue=Promise.resolve();if(!fs.existsSync(this.manifest))this.save();}
 save(){fs.writeFileSync(this.manifest+'.tmp',JSON.stringify(this.assets,null,2));fs.renameSync(this.manifest+'.tmp',this.manifest);}
 async importFile(source,name=path.basename(source),{background=false}={}){
  const ext=path.extname(name).toLowerCase();if(!['.png','.jpg','.jpeg','.webp','.mp4','.mov','.m4v','.wav','.mp3','.aif','.aiff','.m4a','.flac'].includes(ext))throw Error('Unsupported media file');
  const hash=crypto.createHash('sha256');for await(const b of fs.createReadStream(source))hash.update(b);const id=hash.digest('hex').slice(0,24)+(background?'-bg':'');
  if(this.assets[id]?.status==='ready'){this.assets[id].name=name;this.save();return this.assets[id];}
  const dir=path.join(this.root,id);fs.mkdirSync(dir,{recursive:true});const original=path.join(dir,'original'+ext);if(path.resolve(source)!==original)await fs.promises.copyFile(source,original);
  const asset={id,name,status:'queued',background,original:'original'+ext,createdAt:Date.now()};this.assets[id]=asset;this.save();
  this.queue=this.queue.then(()=>this.process(asset)).catch(error=>{asset.status='error';asset.error=error.message;this.save();});return asset;
 }
 async process(asset){
  asset.status='processing';this.save();const dir=path.join(this.root,asset.id),input=path.join(dir,asset.original);
  const probe=JSON.parse((await run('ffprobe',['-v','error','-show_format','-show_streams','-of','json',input])).out),video=probe.streams.find(s=>s.codec_type==='video'),audio=probe.streams.find(s=>s.codec_type==='audio');
  const still=/\.(png|jpe?g|webp)$/i.test(asset.original);asset.kind=still?'image':video?'video':'audio';asset.duration=Number(probe.format.duration)||0;asset.width=video?.width;asset.height=video?.height;asset.hasAudio=Boolean(audio)&&!asset.background;
  const args=['-hide_banner','-v','info','-y','-i',input];let filter;
  if(asset.hasAudio){
   const measured=loudnessJSON((await run('ffmpeg',['-hide_banner','-i',input,'-map','0:a:0','-af','loudnorm=I=-23:TP=-1:LRA=11:print_format=json','-f','null','-'])).err);
   if(Number.isFinite(+measured.input_i))filter=`loudnorm=I=-23:TP=-1:LRA=11:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${measured.target_offset}:linear=true:print_format=json`;
   else{asset.silent=true;filter='anull';}
   asset.loudness={targetLUFS:-23,source:measured};
  }
  let output;
  if(still){output='playback.png';args.push('-map','0:v:0','-frames:v','1','-pix_fmt','rgba','-compression_level','6');}
  else if(video){output='playback.mp4';args.push('-map','0:v:0','-vf',"scale=1920:1080:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1",'-c:v','libx264','-preset','fast','-crf','16','-threads','2','-pix_fmt','yuv420p','-profile:v','high','-g','50','-movflags','+faststart');if(asset.hasAudio)args.push('-map','0:a:0','-af',filter,'-c:a','aac','-b:a','320k','-ar','48000','-ac','2');else args.push('-an');asset.width=1920;asset.height=1080;}
  else{output='playback.wav';args.push('-map','0:a:0','-af',filter,'-c:a','pcm_s24le','-ar','48000','-ac','2');}
  args.push(path.join(dir,output));await run('ffmpeg',args);
  if(asset.hasAudio){const measurement=loudnessJSON((await run('ffmpeg',['-hide_banner','-i',path.join(dir,output),'-map','0:a:0','-af','loudnorm=I=-23:TP=-1:LRA=11:print_format=json','-f','null','-'])).err);asset.loudness.output=measurement;asset.loudness.verified=asset.silent||Math.abs(+measurement.input_i+23)<=.5&&+measurement.input_tp<=-.9;if(!asset.loudness.verified)throw Error('Loudness verification failed: '+measurement.input_i+' LUFS / '+measurement.input_tp+' dBTP');}
  const final=JSON.parse((await run('ffprobe',['-v','error','-show_format','-of','json',path.join(dir,output)])).out);asset.duration=Number(final.format.duration)||asset.duration;asset.file=output;asset.url=`/media/${asset.id}/${output}`;asset.status='ready';asset.bytes=fs.statSync(path.join(dir,output)).size;delete asset.error;this.save();
 }
}
module.exports={MediaLibrary,run,loudnessJSON};

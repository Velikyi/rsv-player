const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
function serveFile(req,res,file){
 let stat;try{stat=fs.statSync(file);}catch{res.writeHead(404);res.end('Not found');return;}
 const mime={'.png':'image/png','.jpg':'image/jpeg','.mp4':'video/mp4','.wav':'audio/wav','.mp3':'audio/mpeg'}[path.extname(file)]||'application/octet-stream';
 let start=0,end=stat.size-1,status=200;const headers={'Content-Type':mime,'Accept-Ranges':'bytes','Access-Control-Allow-Origin':'*','Content-Length':stat.size,'Cache-Control':'public, max-age=31536000, immutable'};
 if(req.headers.range){const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);if(!m){res.writeHead(416,{'Content-Range':`bytes */${stat.size}`});return res.end();}
  if(!m[1]){start=Math.max(0,stat.size-Number(m[2]));}else{start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]));}
  if(start>end||start>=stat.size){res.writeHead(416,{'Content-Range':`bytes */${stat.size}`});return res.end();}
  status=206;headers['Content-Range']=`bytes ${start}-${end}/${stat.size}`;headers['Content-Length']=end-start+1;
 }
 res.writeHead(status,headers);if(req.method==='HEAD')return res.end();const stream=fs.createReadStream(file,{start,end});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
}
async function mediaRoute(req,res,url,library,json){
 if(url.pathname==='/api/media'&&req.method==='GET'){library.reload?.();return json(200,library.assets),true;}
 if(url.pathname==='/api/media/upload'&&req.method==='POST'){
  if(req.headers.origin&&req.headers.origin!==`http://${req.headers.host}`){json(403,{error:'Origin rejected'});return true;}
  const name=path.basename(url.searchParams.get('name')||'upload'),temp=path.join(library.root,randomUUID()+path.extname(name));
  try{let size=0;const out=fs.createWriteStream(temp);try{for await(const chunk of req){size+=chunk.length;if(size>4*1024**3)throw Error('Maximum upload size is 4 GB');if(!out.write(chunk))await new Promise(r=>out.once('drain',r));}await new Promise((resolve,reject)=>{out.on('error',reject);out.end(resolve);});}catch(error){out.destroy();throw error;}
   const asset=await library.importFile(temp,name,{background:url.searchParams.get('background')==='1'});json(202,asset);
  }catch(error){json(400,{error:error.message});}finally{fs.rmSync(temp,{force:true});}return true;
 }
 if(url.pathname.startsWith('/media/')){
  const parts=url.pathname.split('/');const asset=library.assets[parts[2]];
  if(!asset||asset.status!=='ready'||parts.length!==4||parts[3]!==asset.file){json(404,{error:'Media not ready'});return true;}
  serveFile(req,res,path.join(library.root,asset.id,asset.file));return true;
 }
 return false;
}
module.exports={mediaRoute,serveFile};

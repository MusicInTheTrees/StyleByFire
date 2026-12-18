import {audioCatalog,streamAudio} from './audio-library.mjs';
import {createImageSync} from './image-sync.mjs';
import http from 'node:http';
import {imageLibrary,mediaPath} from './image-library.mjs';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID,createHash} from 'node:crypto';
import {validateState} from './app/domain.js';
import {refreshInventory} from './inventory.mjs';
import {LocalAccounts,atomicJSON} from './accounts.mjs';
import {previewWebsiteImport,imageExtension as imageType} from './web-import.mjs';
import {listPreviews,getPreview,getPreviewForGeneration,createPreview,completePreview,previewImage} from './mannequin-store.mjs';
import {providerStatus,generatePreview} from './mannequin-providers.mjs';

const root=path.dirname(fileURLToPath(import.meta.url));
const data=process.env.STYLEBYFIRE_DATA_DIR?path.resolve(process.env.STYLEBYFIRE_DATA_DIR):path.join(root,'.data');
let seed;try{seed=JSON.parse(await readFile(path.join(root,'seed.json'),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;seed={items:[],media:{},reference:null};}
const library=await imageLibrary({root,data});await library.initialize();
const accounts=new LocalAccounts({data,root,seed,library});await accounts.initialize();
const audioDirectory=path.join(library.directory||data,'Audio');
const imageSync=createImageSync({directory:library.directory,data,root});
const port=Number(process.env.PORT||4173);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.json':'application/json','.ico':'image/x-icon'};
const publicImages=new Set(['/ambient-diamond.png','/ambient-geometric.png','/ambient-lattice.png','/ambient-dots.png','/sidebar-pinstripe.png','/brand-flame.png','/brand-monogram.png','/favicon-32.png','/apple-touch-icon.png']);
function send(res,status,value,type='application/json'){res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(type==='application/json'?JSON.stringify(value):value);}
async function body(req,max){const chunks=[];let total=0;for await(const chunk of req){total+=chunk.length;if(total>max)throw Object.assign(Error('The request is too large.'),{status:413});chunks.push(chunk);}return Buffer.concat(chunks);}
async function jsonBody(req,max=16*1024){
 const bytes=await body(req,max);
 let input;
 try{input=JSON.parse(bytes.toString());}
 catch{throw Object.assign(Error('Invalid JSON request.'),{status:400});}
 if(!input||typeof input!=='object'||Array.isArray(input))throw Object.assign(Error('Expected a JSON object.'),{status:400});
 return input;
}
const revision=state=>'"'+createHash('sha256').update(JSON.stringify(state)).digest('hex')+'"';
async function currentState(req,user){
 const state=await accounts.state(user);
 const expected=req.headers['if-match'];
 if(expected!==undefined&&expected!==revision(state)){
  throw Object.assign(Error('This wardrobe changed elsewhere. Export your edits before reloading.'),{status:412});
 }
 return state;
}
const paidAccess=user=>user.ownsLegacy&&!user.isDemo;
const paidMessage='Only the original personal account can use the paid image service.';
async function savePhoto(user,bytes,extension){
 const filename=randomUUID()+'.'+extension;
 await writeFile(path.join(await accounts.imagesDirectory(user),filename),bytes,{flag:'wx'});
 return '/media/'+filename;
}
let writes=Promise.resolve();
function queued(operation){const result=writes.then(operation);writes=result.catch(()=>{});return result;}
const mannequinJobs=new Map();
async function generateMannequin(user,id,provider){
 if(!['openai','local'].includes(provider))throw Object.assign(Error('Choose a configured image provider.'),{status:400});
 if(provider==='openai'&&!paidAccess(user))throw Object.assign(Error(paidMessage),{status:403});
 const key=user.id+':'+id,existing=mannequinJobs.get(key);
 if(existing){if(existing.provider!==provider)throw Object.assign(Error('This preview is already being generated with another provider.'),{status:423});return existing.promise;}
 const promise=(async()=>{
  // Read after earlier image writes so a finishing upload cannot bypass the version preflight.
  const accountFolder=accounts.userFolder(user),preview=await queued(()=>getPreviewForGeneration(accountFolder,id));
  if(preview.imageVersions>=10)throw Object.assign(Error('This preview already has 10 saved image versions.'),{status:400});
  const references=await Promise.all(preview.references.map((_,index)=>previewImage(accountFolder,id,index,{imageFolder:accounts.mediaFolder(user)})));
  const generated=await generatePreview({provider,prompt:preview.prompt,references});
  return queued(()=>completePreview(accountFolder,id,generated.bytes,generated.mime,{imageFolder:accounts.mediaFolder(user)}));
 })();
 mannequinJobs.set(key,{provider,promise});
 try{return await promise;}finally{mannequinJobs.delete(key);}
}
const server=http.createServer(async(req,res)=>{
 try{
  const host=req.headers.host;
  if(![`127.0.0.1:${port}`,`localhost:${port}`].includes(host))return send(res,403,{error:'Only local access is allowed.'});
  if(req.headers.origin&&req.headers.origin!=='http://'+host)return send(res,403,{error:'Cross-origin requests are not allowed.'});
  if(['cross-site','same-site'].includes(req.headers['sec-fetch-site']))return send(res,403,{error:'Cross-site requests are not allowed.'});
  const decoded=decodeURIComponent(new URL(req.url,'http://'+host).pathname);
  if(/[\\\x00-\x1f:]/.test(decoded))return send(res,403,{error:'Invalid path.'});
  const pathname=path.posix.normalize(decoded),route=pathname.toLowerCase();
  const privateAudio=route.startsWith('/audio/');
  const privateMedia=route.startsWith('/media/'),privateThumb=route.startsWith('/thumbs/');
  const mannequinAsset=/^\/api\/mannequin\/[a-f0-9-]+\/(?:image|references\/\d+)$/.test(pathname)&&['GET','HEAD'].includes(req.method);
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'self'");
  if(pathname==='/api/health'&&req.method==='GET')return send(res,200,{app:'StyleByFire',version:2,accounts:true});
  if(pathname==='/api/shutdown'&&req.method==='POST'){
   if(req.headers.origin||req.headers['sec-fetch-site']||req.headers['x-stylebyfire-launcher']!=='stop')return send(res,403,{error:'Use the local launcher to stop StyleByFire.'});
   send(res,200,{ok:true});await writes;server.close();server.closeIdleConnections();return;
  }
  if(pathname==='/api/auth'&&req.method==='GET')return send(res,200,accounts.auth(accounts.current(req)));
  if(pathname==='/api/auth/register'&&req.method==='POST'){const input=await jsonBody(req);return send(res,201,await queued(()=>accounts.register(input,res)));}
  if(pathname==='/api/auth/login'&&req.method==='POST'){const input=await jsonBody(req);return send(res,200,await queued(()=>accounts.login(input,res)));}
  if(pathname==='/api/auth/demo'&&req.method==='POST')return send(res,200,await queued(()=>accounts.demo(res)));
  if(pathname==='/api/auth/logout'&&req.method==='POST')return send(res,200,await queued(()=>accounts.logout(req,res)));
  const user=accounts.current(req);
  if(route.startsWith('/api/')||privateMedia||privateThumb||privateAudio){
   if(!user)return send(res,401,{error:'Sign in to open your wardrobe.'});
   if(pathname.startsWith('/api/')&&!mannequinAsset&&req.headers['x-stylebyfire-account']!==user.id)return send(res,409,{error:'The active account changed in another tab. Reload this page before continuing.'});
  }
  if(pathname==='/api/audio'&&req.method==='GET'){
   const catalog=await audioCatalog(audioDirectory);
   return send(res,200,{tracks:catalog.tracks.map(({file,...track})=>({...track,src:'/audio/'+track.id+'?account='+encodeURIComponent(user.id)}))});
  }
  if(privateAudio){
   if(!['GET','HEAD'].includes(req.method))return send(res,405,{error:'Method not allowed.'});
   if(new URL(req.url,'http://'+host).searchParams.get('account')!==user.id)return send(res,409,{error:'Audio account changed. Reopen the player.'});
   const match=/^\/audio\/([-a-z0-9]{1,100})$/.exec(pathname);if(!match)return send(res,404,{error:'Track not found.'});
   return await streamAudio(req,res,audioDirectory,match[1]);
  }
  if(pathname==='/api/image-sync'&&req.method==='GET')return send(res,200,await imageSync.status(user));
  if(pathname==='/api/image-sync'&&req.method==='POST')return send(res,200,await queued(()=>imageSync.sync(user)));
  if(pathname==='/api/state'&&req.method==='GET'){
   const state=await accounts.state(user);
   res.setHeader('ETag',revision(state));
   return send(res,200,state);
  }
  if(pathname==='/api/mannequin/providers'&&req.method==='GET'){
   const status=await providerStatus();
   const paid=status.providers.find(p=>p.id==='openai');
   if(paid&&!paidAccess(user))Object.assign(paid,{ready:false,configured:false,message:paidMessage});
   return send(res,200,status);
  }
  if(pathname==='/api/mannequin'&&req.method==='GET')return send(res,200,{previews:await listPreviews(accounts.userFolder(user))});
  if(pathname==='/api/mannequin'&&req.method==='POST'){
   const input=await jsonBody(req);
   const preview=await queued(async()=>createPreview({userFolder:accounts.userFolder(user),imageFolder:accounts.mediaFolder(user),state:await accounts.state(user),itemIds:input?.itemIds,mode:input?.mode,bodyShape:input?.bodyShape,pose:input?.pose,resolveSource:src=>accounts.mediaFile(user,src)}));
   return send(res,preview.reused?200:201,preview);
  }
  const mannequinRoute=pathname.match(/^\/api\/mannequin\/([a-f0-9-]+)(?:\/(image|generate|references\/([0-9]+)))?$/);
  if(mannequinRoute){
   const [,id,asset,index]=mannequinRoute,accountFolder=accounts.userFolder(user);
   if(!asset&&req.method==='GET')return send(res,200,await getPreview(accountFolder,id));
   if(asset&&asset!=='generate'&&['GET','HEAD'].includes(req.method)){const image=await previewImage(accountFolder,id,index===undefined?undefined:Number(index),{imageFolder:accounts.mediaFolder(user)});res.writeHead(200,{'Content-Type':image.mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(req.method==='HEAD'?undefined:image.bytes);}
   if(asset==='image'&&req.method==='POST'){
    const bytes=await body(req,20*1024*1024);
    return send(res,200,await queued(()=>{if(mannequinJobs.has(user.id+':'+id))throw Object.assign(Error('Wait for this preview to finish generating before uploading an image.'),{status:423});return completePreview(accountFolder,id,bytes,undefined,{imageFolder:accounts.mediaFolder(user)});}));
   }
   if(asset==='generate'&&req.method==='POST'){const input=await jsonBody(req);return send(res,200,await generateMannequin(user,id,input?.provider));}
   return send(res,405,{error:'Method not allowed.'});
  }
  if(pathname==='/api/web-import/preview'&&req.method==='POST'){
   const input=await jsonBody(req);
   const result=await previewWebsiteImport({url:input?.url,saveImage:(bytes,extension)=>queued(()=>savePhoto(user,bytes,extension))});
   return send(res,200,result);
  }
  if(pathname==='/api/inventory/refresh'&&req.method==='POST'){
   if(!user.ownsLegacy)return send(res,403,{error:'Folder refresh belongs to the original wardrobe account. Import photos into this account instead.'});
   const result=await queued(async()=>{
    const state=await currentState(req,user);
    const refreshed=await refreshInventory({root:library.inventoryRoot,data:accounts.mediaFolder(user),state,seed});
    validateState(refreshed.state);
    await accounts.validateSources(user,refreshed.state);
    await atomicJSON(accounts.stateFile(user),refreshed.state);
    return refreshed;
   });
   res.setHeader('ETag',revision(result.state));
   return send(res,200,result);
  }
  if(pathname==='/api/state'&&req.method==='PUT'){
   const next=validateState(await jsonBody(req,12*1024*1024));
   await queued(async()=>{
    if(req.headers['if-match']!==undefined)await currentState(req,user);
    await accounts.validateSources(user,next);
    await atomicJSON(accounts.stateFile(user),next);
   });
   res.setHeader('ETag',revision(next));
   return send(res,200,{ok:true});
  }
  if(pathname==='/api/images'&&req.method==='POST'){
   const bytes=await body(req,20*1024*1024),ext=imageType(bytes);if(!ext)return send(res,415,{error:'Please choose a JPEG, PNG, or WebP photo. Convert HEIC photos first.'});
   return send(res,201,{src:await queued(()=>savePhoto(user,bytes,ext))});
  }
  if(pathname.startsWith('/api/'))return send(res,404,{error:'Endpoint not found.'});
  if(!['GET','HEAD'].includes(req.method))return send(res,405,{error:'Method not allowed.'});
  let file;
  if(privateMedia)file=await accounts.mediaFile(user,pathname);
  else if(privateThumb){
   if(!user.ownsLegacy||!/^\/thumbs\/seed-[a-z0-9_-]+\.(jpg|png|webp)$/i.test(pathname))return send(res,404,{error:'Photo not found.'});
   file=await mediaPath(library.thumbs,pathname.slice(8));
  }
  else{
   if(pathname!=='/'&&!publicImages.has(pathname)&&!/^\/[a-z0-9_-]+\.(html|js|css|svg|ico|woff2)$/i.test(pathname))return send(res,404,{error:'File not found.'});
   const base=path.join(root,'app');file=path.resolve(base,'.'+(pathname==='/'?'/index.html':pathname));if(!file.startsWith(base+path.sep))return send(res,403,{error:'Invalid path.'});
  }
  const bytes=await readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':privateMedia||privateThumb?'no-store':'no-cache','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:bytes);
 }catch(error){
  if(res.headersSent||res.destroyed)return res.destroy();
  if(error.code==='ENOENT')return send(res,404,{error:'File not found.'});
  if(error instanceof URIError||error instanceof TypeError||error instanceof RangeError)return send(res,400,{error:'Invalid request or data format.'});
  if(error instanceof SyntaxError||error.code)return send(res,500,{error:'Local data could not be read or written. Check the files and available disk space.'});
  send(res,error.status||400,{error:error.message});
 }
});
server.listen(port,'127.0.0.1',()=>console.log(`StyleByFire is ready at http://127.0.0.1:${port}\nLocal account wardrobes are stored in .data/accounts/. Ctrl+C to stop.`));
server.on('error',error=>{console.error(error.code==='EADDRINUSE'?`Port ${port} is in use. If StyleByFire is already running, open http://127.0.0.1:${port}`:error.message);process.exitCode=1;});

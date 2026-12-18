import {readFile,mkdir,lstat,realpath} from 'node:fs/promises';
import path from 'node:path';

const invalidPath=()=>Object.assign(Error('Media path is missing or uses a link.'),{status:404});
const within=(base,file)=>{
 const relative=path.relative(base,file);
 return relative!=='..'&&!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative);
};
function separate(directory,root,data){
 if([root,data].some(base=>within(base,directory)||within(directory,base)))throw Error('Choose a separate folder outside the application and account-data folders.');
}

// Check each component before creating descendants, including Windows junctions.
export async function mediaDirectory(base,relative='',create=false){
 const target=path.resolve(base,relative);
 if(!within(base,target))throw invalidPath();
 let current=path.resolve(base);
 if(create)await mkdir(current,{recursive:true});
 for(const part of ['',...path.relative(base,target).split(path.sep).filter(Boolean)]){
  current=path.join(current,part);
  if(create&&part)await mkdir(current).catch(error=>{if(error.code!=='EEXIST')throw error;});
  const info=await lstat(current);
  if(!info.isDirectory()||info.isSymbolicLink())throw invalidPath();
 }
 return target;
}

export async function mediaPath(base,relative,maxBytes=Infinity){
 const file=path.resolve(base,relative);
 if(!within(base,file))throw invalidPath();
 await mediaDirectory(base,path.relative(base,path.dirname(file)));
 const info=await lstat(file);
 if(!info.isFile()||info.isSymbolicLink())throw invalidPath();
 if(info.size>maxBytes)throw Object.assign(Error('This media file exceeds the size limit.'),{status:413});
 return file;
}

export const LOCAL_CONFIG='stylebyfire.local.json';
export async function imageLibrary({root,data,env=process.env}){
 let config={};
 try{config=JSON.parse(await readFile(path.join(root,LOCAL_CONFIG),'utf8'));}
 catch(error){if(error.code!=='ENOENT')throw Error('Cannot read '+LOCAL_CONFIG+': '+error.message);}
 const selected=env.STYLEBYFIRE_IMAGE_DIR||config.imageLibrary;
 if(selected!==undefined&&(typeof selected!=='string'||!selected.trim()))throw Error('imageLibrary must be a nonempty folder path.');
 const directory=selected?path.resolve(root,selected):null;
 if(directory)separate(directory,root,data);
 const library={
  directory,
  inventoryRoot:directory||root,
  thumbs:path.join(directory||path.join(root,'app'),'thumbs'),
  legacyImages:directory?path.join(directory,'legacy','images'):path.join(data,'images'),
  accountFolder(user){return path.join(directory&&!user.isDemo?directory:data,'accounts',user.id);},
  async initialize(){
   if(directory){
    await mkdir(directory,{recursive:true});
    separate(await realpath(directory),await realpath(root),await realpath(data).catch(error=>{if(error.code==='ENOENT')return data;throw error;}));
    for(const name of ['Cap','Top','Bottom','Socks','Shoes','Accessories'])await mediaDirectory(directory,path.join('ClothingImages',name),true);
   }
  }
 };
 return library;
}

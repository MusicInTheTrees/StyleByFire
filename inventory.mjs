import {addWorkSuitability} from './app/work.js';
import {mediaDirectory,mediaPath} from './image-library.mjs';
import {imageExtension,MAX_IMAGE_BYTES} from './web-import.mjs';
import {readdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {DEFAULT_ADJUSTMENTS} from './app/domain.js';
import {golfCandidate} from './app/golf.js';

const pretty=value=>value.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ');
export function inferLabels(relative){
 const folders=relative.replaceAll('\\','/').split('/').slice(1,-1);const root=(folders[0]||'').toLowerCase();const rest=folders.slice(1).map(pretty);
 const labels={category:'Top',role:'base',subcategory:folders.map(pretty).join(' / '),modes:['Casual'],formality:2};
 if(['caps','cap','hats'].includes(root)){labels.category='Cap';labels.subcategory=rest.join(' / ');}
 else if(['shoes','footwear'].includes(root)){labels.category='Shoes';labels.subcategory=rest.join(' / ');if(rest.some(s=>/dress/i.test(s))){labels.formality=3;labels.modes=['Casual','Business'];}}
 else if(['accessories','belts','ties','wallets','scarves','scarfs','wristbands','wrist bands','necklaces','earrings','earings','watches','eyewear','eye wear','glasses','sunglasses','rings','brooches','broaches'].includes(root)){labels.category='Accessories';labels.subcategory=(root==='accessories'?rest:folders.map(pretty)).join(' / ');if(/tie/i.test(labels.subcategory)){labels.formality=3;labels.modes=['Casual','Business'];}}
 else if(root==='socks'){labels.category='Socks';labels.subcategory=rest.join(' / ');labels.modes=['Casual','Business'];}
 else if(['pants','bottom','bottoms','skirts','leggings'].includes(root)){labels.category='Bottom';labels.role=root==='leggings'?'leggings':'base';labels.modes=['Casual','Business'];}
 else if(['jackets','outerwear'].includes(root)){labels.role='outerwear';labels.subcategory=['Outerwear',...rest].join(' / ');labels.modes=['Casual','Business'];}
 else if(['dresses','dress'].includes(root)){labels.role='dress';labels.subcategory=['Dresses',...rest].join(' / ');}
 else if(['shirts','tops','top','blouses'].includes(root)){labels.modes=['Casual','Business'];}
 // The optional on-disk scaffold uses the same six category roots as the app.
 if(['top','tops','bottom','bottoms'].includes(root))labels.subcategory=rest.join(' / ');
 if(['top','tops'].includes(root)&&/^dresses$/i.test(rest[0]||''))labels.role='dress';
 if(['top','tops'].includes(root)&&/^outerwear$/i.test(rest[0]||''))labels.role='outerwear';
 if(['bottom','bottoms'].includes(root)&&/^leggings$/i.test(rest[0]||''))labels.role='leggings';
 if(/athletic|activewear|sportswear|running/i.test(relative)){labels.modes=['Sport','Casual'];labels.formality=1;}
 if(labels.category==='Bottom'&&/^(pants|bottoms?)$/i.test(root)&&rest.some(s=>/^heavy ?duty$|^work$/i.test(s))){labels.subcategory='Pants / Work / Utility';labels.modes=['Work','Casual'];labels.formality=1;}
 if(labels.category==='Bottom'&&rest.some(s=>/^sport$/i.test(s))){labels.subcategory='Pants / Sport / Relaxed trousers';labels.modes=['Casual','Sport'];labels.formality=2;}
 return labels;
}
export async function refreshInventory({root,data,state,seed}){
 const next=structuredClone(state);const known=new Set([...(next.inventoryPaths||[]),...next.items.map(i=>i.sourcePath||seed.media[i.src.slice(7)]).filter(Boolean)]);let added=0;const skipped=[];
 async function walk(dir){const results=[];for(const entry of await readdir(dir,{withFileTypes:true})){if(entry.isSymbolicLink()||entry.name.startsWith('.'))continue;const full=path.join(dir,entry.name);if(entry.isDirectory())results.push(...await walk(full));else if(entry.isFile())results.push(full);}return results;}
 let source;
 try{source=await mediaDirectory(root,'ClothingImages');}
 catch(error){if(error.code==='ENOENT')return {state:next,added,skipped};throw error;}
 const destination=await mediaDirectory(data,'images',true);
 for(const file of await walk(source)){
  const relative=path.relative(root,file).split(path.sep).join('/');if(known.has(relative)||relative.toLowerCase().includes('/imagebackgrounds/'))continue;
  const ext=path.extname(file).toLowerCase();if(!['.jpg','.jpeg','.png','.webp'].includes(ext)){skipped.push(path.basename(file));continue;}
  const existingSeed=seed.items.find(i=>i.sourcePath===relative||seed.media[i.src.slice(7)]===relative);
  let item;
  if(existingSeed)item=structuredClone(existingSeed);
  else{
   let bytes;
   try{bytes=await readFile(await mediaPath(root,relative,MAX_IMAGE_BYTES));}
   catch(error){if(error.status===413||error.code==='ENOENT'){skipped.push(path.basename(file));continue;}throw error;}
   const extension=imageExtension(bytes);
   if(!extension||bytes.length>MAX_IMAGE_BYTES){skipped.push(path.basename(file));continue;}
   const hash=createHash('sha256').update(relative).digest('hex').slice(0,32);
   const filename=createHash('sha256').update(bytes).digest('hex')+'.'+extension;
   try{await writeFile(path.join(destination,filename),bytes,{flag:'wx'});}
   catch(error){
    if(error.code!=='EEXIST')throw error;
    const existing=await readFile(await mediaPath(destination,filename,MAX_IMAGE_BYTES));
    if(!existing.equals(bytes))throw Error('An existing inventory photo has changed. Restore the file before refreshing.');
   }
   item={id:'folder-'+hash,name:pretty(path.parse(file).name).trim().slice(0,200)||'Imported piece',...inferLabels(relative),src:'/media/'+filename,sourcePath:relative,color:'Gray',colorVerified:false,pattern:'Solid',warmth:1,tags:[],favorite:false,notes:'Imported from your clothing folder. Review the name, color, pattern, formality, and occasion labels.',stylistNotes:'',adjustments:structuredClone(DEFAULT_ADJUSTMENTS)};
  }
  if(!item.modes.includes('Golf')&&golfCandidate(item))item.modes.push('Golf');
  addWorkSuitability(item);
  next.items.push(item);known.add(relative);added++;
  if(item.subcategory&&!next.subcategories.some(s=>s.category===item.category&&s.path===item.subcategory))next.subcategories.push({category:item.category,path:item.subcategory});
 }
 next.inventoryPaths=[...known];return {state:next,added,skipped};
}

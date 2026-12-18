import {MODES,slotFor,accessoryType,validateLocks,assessOutfit} from './domain.js';
import {buildPreviewSpec,previewKey} from './mannequin.js';

// Keep the latest belt in selection order, including when reopening older looks.
function keepLastBelt(items){
 const belt=items.findLastIndex(item=>accessoryType(item)==='belt');
 return belt<0?items:items.filter((item,index)=>index===belt||accessoryType(item)!=='belt');
}

export function designerPieces(ids,wardrobe){
 return keepLastBelt([...new Set(ids)].map(id=>wardrobe.find(item=>item.id===id)).filter(Boolean));
}

export function toggleOutfitPin(locked,piece,items){
 if(locked.includes(piece.id))return locked.filter(id=>id!==piece.id);
 return designerPieces([...locked,piece.id],items).map(item=>item.id);
}

// Manual choices replace the occupied clothing slot. Other accessories can be combined.
export function toggleOutfitPiece(items,piece){
 if(items.some(item=>item.id===piece.id))return items.filter(item=>item.id!==piece.id);
 const errors=validateLocks([piece]);
 if(errors.length)throw Error(errors.join(' '));
 const slot=slotFor(piece);
 const next=items.filter(item=>{
  const existing=slotFor(item);
  if(slot!=='accessory'&&existing===slot)return false;
  if(slot==='dress'&&['top','bottom'].includes(existing))return false;
  if(['top','bottom'].includes(slot)&&existing==='dress')return false;
  return true;
 });
 const selected=keepLastBelt([...next,piece]);
 if(selected.length>20)throw Error('An outfit can contain up to 20 pieces for its mannequin preview.');
 return selected;
}

export function manualOutfit(items,mode,state){
 // Personal stylist exclusions guide suggestions; explicit manual choices remain possible.
 const result={items,errors:validateLocks(items),...assessOutfit(items,mode,state.rules[mode],state.profile)};
 const excluded=items.filter(item=>item.tags.some(tag=>state.profile.avoidTags.some(avoid=>avoid.toLowerCase()===tag.toLowerCase())));
 if(excluded.length)result.warnings.push(`Manually selected despite excluded tags: ${excluded.map(item=>item.name).join(', ')}.`);
 return result;
}

export function restoreOutfitDraft(value,state){
 if(!value||!MODES.includes(value.mode)||!Array.isArray(value.itemIds)||value.itemIds.length>20||!value.itemIds.every(id=>typeof id==='string'))return null;
 const items=designerPieces(value.itemIds,state.items);
 const editingLookId=typeof value.editingLookId==='string'&&state.looks.some(look=>look.id===value.editingLookId)?value.editingLookId:null;
 return {mode:value.mode,method:value.method==='manual'?'manual':'stylist',items,editingLookId,locked:Array.isArray(value.locked)?designerPieces(value.locked,state.items).map(item=>item.id):[]};
}

export function previewMatchesOutfit(detail,state,itemIds,mode){
 if(detail?.status!=='complete'||!detail.imageSrc)return false;
 try{return previewKey(detail.spec)===previewKey(buildPreviewSpec(state,itemIds,{mode,bodyShape:detail.spec.bodyShape,pose:detail.spec.pose}));}
 catch{return false;}
}

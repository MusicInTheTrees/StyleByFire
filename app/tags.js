export const tagName=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ');
export const tagKey=value=>tagName(value).toLowerCase();
export function uniqueTags(values){
 const names=new Map();
 for(const value of values){const name=tagName(value),key=tagKey(name);if(key&&!names.has(key))names.set(key,name);}
 return [...names.values()];
}
export function wardrobeTags(state){
 return uniqueTags([...(state.tagLibrary||[]),...state.items.flatMap(item=>item.tags||[])]).sort((a,b)=>a.localeCompare(b,undefined,{sensitivity:'base'}));
}
export function createTagDraft(selected,library){
 const known=uniqueTags([...library,...selected]),names=new Map(known.map(name=>[tagKey(name),name]));
 return {tags:uniqueTags(selected).map(name=>names.get(tagKey(name))),library:known,editing:null,value:'',dirty:false};
}
export function chooseTag(draft,name){
 const existing=draft.library.find(tag=>tagKey(tag)===tagKey(name))||tagName(name);
 if(!draft.tags.some(tag=>tagKey(tag)===tagKey(existing)))draft.tags.push(existing);
 draft.editing=existing;draft.value=existing;draft.dirty=false;
}
export function removeTag(draft,name){
 draft.tags=draft.tags.filter(tag=>tagKey(tag)!==tagKey(name));
 draft.value=name;draft.editing=null;draft.dirty=false;
}
export function clearTagInput(draft){draft.value='';draft.editing=null;draft.dirty=false;}
export function saveTag(draft){
 const entered=tagName(draft.value);
 if(!entered)throw Error('Enter a tag name first.');
 if(entered.includes(','))throw Error('Add one tag at a time.');
 if(entered.length>200)throw Error('Keep tag names under 200 characters.');
 const name=draft.library.find(tag=>tagKey(tag)===tagKey(entered))||entered;
 const next=draft.editing?draft.tags.map(tag=>tagKey(tag)===tagKey(draft.editing)?name:tag):[...draft.tags,name];
 draft.tags=uniqueTags(next);draft.library=uniqueTags([...draft.library,name]);
 clearTagInput(draft);return name;
}
export function tagDraftResult(draft){
 // Removed chips leave their name available for reuse without silently adding it back.
 if(draft.dirty&&tagName(draft.value))saveTag(draft);
 return {tags:[...draft.tags],library:uniqueTags([...draft.library,...draft.tags])};
}

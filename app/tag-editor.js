import {createTagDraft,chooseTag,removeTag,clearTagInput,saveTag,tagDraftResult,tagKey} from './tags.js';

export function mountTagEditor(host,{selected,library,escape}){
 const draft=createTagDraft(selected,library);
 host.innerHTML=`<fieldset class="tag-editor"><legend>Tags</legend>
 <div class="piece-tags" aria-label="Tags on this piece"></div>
 <label for="piece-tag-input">Add or edit a tag</label>
 <div class="tag-entry-row"><div class="tag-input-wrap"><input id="piece-tag-input" type="text" maxlength="200" autocomplete="off" placeholder="Choose a tag or type a new one" aria-describedby="tag-editor-help"><button type="button" class="tag-clear" data-tag-action="clear" aria-label="Clear tag text" title="Clear text">×</button></div>
 <button type="button" class="btn primary" data-tag-action="save">Save tag</button>
 <button type="button" class="btn secondary" data-tag-action="remove" disabled>Remove tag</button></div>
 <p class="field-note" id="tag-editor-help">Save piece keeps these changes and adds new tags to your wardrobe’s library. Editing a tag here only changes this piece.</p>
 <p class="tag-feedback" role="status" aria-live="polite"></p>
 <details class="tag-library"><summary>Existing tags <span class="tag-library-count"></span></summary>
 <label class="tag-library-search">Find an existing tag<input type="search" placeholder="Search your tag library" aria-label="Search existing tags"></label>
 <div class="tag-library-list" aria-label="Existing wardrobe tags"></div></details></fieldset>`;
 const input=host.querySelector('#piece-tag-input'),selectedHost=host.querySelector('.piece-tags'),libraryHost=host.querySelector('.tag-library-list'),search=host.querySelector('input[type=search]'),feedback=host.querySelector('.tag-feedback');
 function controls(){
  host.querySelector('[data-tag-action=save]').textContent=draft.editing?'Update tag':'Save tag';
  host.querySelector('[data-tag-action=remove]').disabled=!draft.editing;
 }
 function render(){
  selectedHost.innerHTML=draft.tags.length?draft.tags.map(name=>`<span class="piece-tag ${tagKey(name)===tagKey(draft.editing)?'is-editing':''}"><button type="button" data-tag-action="edit" data-tag-name="${escape(name)}" aria-label="Edit tag ${escape(name)}" aria-pressed="${tagKey(name)===tagKey(draft.editing)}">${escape(name)}</button><button type="button" class="tag-remove" data-tag-action="remove-chip" data-tag-name="${escape(name)}" aria-label="Remove tag ${escape(name)}" title="Remove from this piece">×</button></span>`).join(''):'<span class="field-note">No tags yet. Add one below or choose from your library.</span>';
  const filter=tagKey(search.value),names=draft.library.slice().sort((a,b)=>a.localeCompare(b,undefined,{sensitivity:'base'})).filter(name=>tagKey(name).includes(filter));
  libraryHost.innerHTML=names.length?names.map(name=>{const active=draft.tags.some(tag=>tagKey(tag)===tagKey(name));return `<button type="button" class="library-tag ${active?'is-selected':''}" data-tag-action="choose" data-tag-name="${escape(name)}" aria-pressed="${active}">${escape(name)}${active?'<span aria-hidden="true"> ✓</span>':''}</button>`;}).join(''):'<p class="field-note">No matching tags. Type a new one above.</p>';
  host.querySelector('.tag-library-count').textContent=`(${draft.library.length})`;controls();
 }
 function action(kind,name){
  try{
   if(kind==='edit'||kind==='choose'){chooseTag(draft,name);feedback.textContent=`Editing “${name}” on this piece.`;}
   if(kind==='remove-chip'||kind==='remove'){const removed=name||draft.editing;if(!removed)return;removeTag(draft,removed);feedback.textContent=`Removed “${removed}” from this piece. It stays in your library.`;}
   if(kind==='clear'){clearTagInput(draft);feedback.textContent='Text cleared. Your tags are unchanged.';}
   if(kind==='save'){draft.value=input.value;const saved=saveTag(draft);feedback.textContent=`“${saved}” added. Save piece to keep your changes.`;}
   input.value=draft.value;render();input.focus();if(kind==='edit'||kind==='choose')input.select();
  }catch(error){feedback.textContent=error.message;input.focus();}
 }
 host.addEventListener('click',event=>{const button=event.target.closest('[data-tag-action]');if(button&&!button.disabled){event.preventDefault();action(button.dataset.tagAction,button.dataset.tagName);}});
 input.addEventListener('input',()=>{draft.value=input.value;draft.dirty=true;feedback.textContent='';});
 input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();action('save');}});
 search.addEventListener('input',render);
 search.addEventListener('keydown',event=>{if(event.key==='Enter')event.preventDefault();});
 render();
 return {result(){try{return tagDraftResult(draft);}catch(error){feedback.textContent=error.message;input.focus();throw error;}}};
}

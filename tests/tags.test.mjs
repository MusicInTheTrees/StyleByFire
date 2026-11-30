import test from 'node:test';
import assert from 'node:assert/strict';
import {uniqueTags,wardrobeTags,createTagDraft,chooseTag,removeTag,saveTag,clearTagInput,tagDraftResult} from '../app/tags.js';
import {validateState,DEFAULT_PROFILE,DEFAULT_RULES} from '../app/domain.js';

test('library collects tags across pieces and keeps canonical names without case or spacing duplicates',()=>{
 assert.deepEqual(uniqueTags(['FLX','flx','  Long   Sleeve  ','long sleeve','ＦＬＸ','']),['FLX','Long Sleeve']);
 const state={tagLibrary:['Warm','FLX'],items:[{tags:['flx','Polo']},{tags:['POLO','long sleeve']}]};
 assert.deepEqual(wardrobeTags(state),['FLX','long sleeve','Polo','Warm']);
 assert.deepEqual(wardrobeTags({items:[]}),[]);
});
test('clicking a reusable label adds it once and selects its name for editing',()=>{
 const d=createTagDraft(['Polo'],['Polo','Warm']);chooseTag(d,'Warm');chooseTag(d,'warm');
 assert.deepEqual(d.tags,['Polo','Warm']);assert.equal(d.value,'Warm');assert.equal(d.editing,'Warm');
});
test('editing one piece preserves other pieces and retains both old and new library tags',()=>{
 const original=['Polo','FLX'],library=['Polo','FLX'];const d=createTagDraft(original,library);
 chooseTag(d,'Polo');d.value='Short sleeve';saveTag(d);
 assert.deepEqual(d.tags,['Short sleeve','FLX']);assert.deepEqual(original,['Polo','FLX']);assert.deepEqual(library,['Polo','FLX']);
 assert(d.library.includes('Polo'));assert(d.library.includes('Short sleeve'));
});
test('renaming to an existing tag merges duplicates and reuses the existing spelling',()=>{
 const d=createTagDraft(['Polo','Warm'],['Polo','Warm']);chooseTag(d,'Polo');d.value='  WARM  ';saveTag(d);
 assert.deepEqual(d.tags,['Warm']);assert.deepEqual(d.library,['Polo','Warm']);
});
test('X removes only the piece tag and leaves text for reuse without readding on Save piece',()=>{
 const d=createTagDraft(['Polo'],['Polo']);removeTag(d,'Polo');
 assert.equal(d.value,'Polo');assert.deepEqual(tagDraftResult(d),{tags:[],library:['Polo']});
 saveTag(d);assert.deepEqual(d.tags,['Polo']);
});
test('input X clears the edit independently of tags',()=>{
 const d=createTagDraft(['Polo'],['Polo']);chooseTag(d,'Polo');d.value='Wrong';d.dirty=true;
 clearTagInput(d);assert.equal(d.value,'');assert.equal(d.editing,null);assert.deepEqual(tagDraftResult(d).tags,['Polo']);
});
test('Save piece includes unfinished typed tag edits and rejects comma lists',()=>{
 const d=createTagDraft([],[]);d.value='  Summer   Weight ';d.dirty=true;
 assert.deepEqual(tagDraftResult(d),{tags:['Summer Weight'],library:['Summer Weight']});
 chooseTag(d,'Summer Weight');d.value='Summer, Winter';assert.throws(()=>saveTag(d),/one tag/);
 assert.deepEqual(d.tags,['Summer Weight']);d.value=' ';assert.throws(()=>saveTag(d),/name first/);
});
test('library survives round trips with unused tags and does not appear in other accounts',()=>{
 const state={version:1,items:[],looks:[],subcategories:[],profile:structuredClone(DEFAULT_PROFILE),rules:structuredClone(DEFAULT_RULES),tagLibrary:['Warm','FLX']};
 assert.deepEqual(validateState(JSON.parse(JSON.stringify(state))).tagLibrary,['Warm','FLX']);
 assert.deepEqual(wardrobeTags({...state,tagLibrary:undefined}),[]);
 for(const invalid of ['Warm',[null],[''],['   '],{}])assert.throws(()=>validateState({...state,tagLibrary:invalid}),/tag library/);
});

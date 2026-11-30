import test from 'node:test';
import assert from 'node:assert/strict';
import {MODES,CATEGORIES,DEFAULT_RULES,DEFAULT_PROFILE,validateState,outfitCandidates,outfitCandidateIssues,generateOutfit} from '../app/domain.js';
import {prepareBulkEdit} from '../app/wardrobe-tools.js';
import {defaultWeeklySettings} from '../app/weekly-settings.js';
import {generateWeeklyPlan} from '../app/weekly-planner.js';

function wardrobe(mode){
 return {version:1,looks:[],subcategories:[],rules:structuredClone(DEFAULT_RULES),profile:structuredClone(DEFAULT_PROFILE),
  items:CATEGORIES.map(category=>({id:category,name:`My ${category}`,category,role:'base',subcategory:'',tags:['personal choice'],modes:[mode],color:'Navy',colorVerified:true,pattern:'Solid',formality:DEFAULT_RULES[mode].minFormality,warmth:1,favorite:false,src:'/media/seed-test.jpg'}))};
}

for(const mode of MODES){
 test(`${mode}: every category honors saved suitability; unchecking it removes eligibility`,()=>{
  const state=validateState(JSON.parse(JSON.stringify(wardrobe(mode))));
  assert.equal(outfitCandidates(state.items,mode,state.rules[mode],state.profile).length,CATEGORIES.length);
  const look=generateOutfit(state.items,mode,state.rules[mode],state.profile);
  assert.equal(look.complete,true);assert(look.items.some(i=>i.category==='Shoes'));
  const cleared=prepareBulkEdit(state,state.items.map(i=>i.id),{modes:[]}).state;
  validateState(cleared);
  assert.equal(outfitCandidates(cleared.items,mode,cleared.rules[mode],cleared.profile).length,0);
  const restored=prepareBulkEdit(cleared,cleared.items.map(i=>i.id),{modes:[mode]}).state;
  assert.equal(outfitCandidates(restored.items,mode,restored.rules[mode],restored.profile).length,CATEGORIES.length);
  const settings=defaultWeeklySettings();settings.days.forEach((d,n)=>{d.enabled=n===0;d.mode=mode;});
  const plan=generateWeeklyPlan(restored,settings,42);
  assert(plan.days[0].itemIds.includes('Shoes'));
 });
}

test('existing Golf selections work without golf words; strict label checks are opt-in',()=>{
 const state=wardrobe('Golf');delete state.rules.Golf.golfEnforceLabels;
 const shoes=state.items.find(i=>i.category==='Shoes');shoes.name='Black and gray Sonoma derby shoes';shoes.tags=['lace-up','derby','smart casual','two-tone','sonoma'];shoes.subcategory='Dress shoes / Derbies';shoes.formality=2;
 validateState(state);
 const look=generateOutfit(state.items,'Golf',state.rules.Golf,state.profile);
 assert.equal(look.complete,true);assert(look.items.includes(shoes));
 assert(!look.warnings.some(w=>w.includes('not marked')));
 assert(look.warnings.some(w=>w.includes('confirm course approval and grip')));
 assert.deepEqual(outfitCandidateIssues(shoes,'Golf',state.rules.Golf,state.profile),[]);
 const strict={...state.rules.Golf,golfEnforceLabels:true};
 assert(outfitCandidateIssues(shoes,'Golf',strict,state.profile).some(w=>w.startsWith('Strict Golf label rule:')));
 assert(generateOutfit(state.items,'Golf',strict,state.profile).missing.includes('Shoes'));
});

test('Golf suitability still respects availability, formality and avoided tags',()=>{
 const state=wardrobe('Golf'),shoe=state.items.find(i=>i.category==='Shoes');
 for(const patch of [{availability:'laundry'},{formality:5},{tags:['AVOID ME']}]){
  const profile={...state.profile,avoidTags:['avoid me']};
  assert.equal(outfitCandidates([{...shoe,...patch}],'Golf',state.rules.Golf,profile).length,0);
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyWardrobe} from '../accounts.mjs';
import {buildPreviewSpec} from '../app/mannequin.js';
import {openMannequin,closeMannequin} from '../app/mannequin-ui.js';

async function studio(t,{status=null,blocked=false,fail=false}={}){
 const state=emptyWardrobe();
 state.items=['Top','Bottom'].map((category,n)=>({id:String(n),name:category,category,role:'base',favorite:false,colorVerified:true,subcategory:'',color:'Black',pattern:'Solid',formality:2,warmth:1,tags:[],modes:['Business'],src:`/media/${n}.jpg`}));
 const itemIds=state.items.map(i=>i.id),spec=buildPreviewSpec(state,itemIds,{mode:'Business'});
 const detail={id:'test-request',status:status||'prepared',spec,mode:'Business',bodyShape:'straight',itemIds,createdAt:'2026-12-03',references:spec.items,imageSrc:status==='complete'?'/image.png':null};
 const result={html:'',copied:[],posts:0,selected:false};
 const input={focus(){},select(){result.selected=true;}};
 const dialog={open:true,contains:()=>false,addEventListener(){},removeEventListener(){},setAttribute(){},removeAttribute(){},querySelector:selector=>selector==='#mannequin-request-message'?input:null};
 const doc=Object.getOwnPropertyDescriptor(globalThis,'document'),nav=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{querySelector:()=>dialog,activeElement:null}});
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{async writeText(message){if(blocked)throw Error('Denied');result.copied.push(message);}}}});
 t.after(()=>{closeMannequin();for(const [name,descriptor] of [['document',doc],['navigator',nav]]){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}});
 await openMannequin({state,itemIds,mode:'Business',accountId:'test-account',escape:s=>String(s??''),photo:()=>'',modalHead:()=>'<h2>Preview</h2>',openModal:html=>{result.html=html;},api:async(url,options)=>{
  if(url.endsWith('/providers'))return {providers:[]};
  if(options.method==='POST'){result.posts++;if(fail)throw Error('Could not save references');return detail;}
  if(url==='/api/mannequin')return {previews:status?[detail]:[]};
  return detail;
 }});
 return result;
}
test('opening a new mannequin preview prepares and copies its request without another click',async t=>{
 const r=await studio(t);assert.equal(r.posts,1);assert.equal(r.copied.length,1);assert.match(r.copied[0],/Generate mannequin request test-request/);assert.match(r.html,/Copied\. Paste/);
});
test('an existing prepared preview is copied without creating a duplicate',async t=>{
 const r=await studio(t,{status:'prepared'});assert.equal(r.posts,0);assert.equal(r.copied.length,1);
});
test('viewing a completed mannequin does not overwrite the clipboard or create requests',async t=>{
 const r=await studio(t,{status:'complete'});assert.equal(r.posts,0);assert.deepEqual(r.copied,[]);assert.match(r.html,/image.png/);
});
test('blocked clipboard keeps the prepared request and a visible retry message',async t=>{
 const r=await studio(t,{blocked:true});assert.equal(r.posts,1);assert.equal(r.selected,true);assert.match(r.html,/automatic copying was blocked/);assert.match(r.html,/id="mannequin-copy"/);
});
test('failed preparation does not copy an invalid request',async t=>{
 const r=await studio(t,{fail:true});assert.deepEqual(r.copied,[]);assert.match(r.html,/Could not save references/);
});

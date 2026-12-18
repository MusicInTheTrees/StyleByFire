import test from 'node:test';
import assert from 'node:assert/strict';
import {createWardrobeClient} from '../app/wardrobe-client.js';
import {validateState} from '../app/domain.js';
import {LocalAccounts,emptyWardrobe} from '../accounts.mjs';
import {clearPhotoCache,loadPhoto} from '../app/photos.js';

test('the browser sends the last successful revision and keeps it after a conflict',async()=>{
 const user={id:'first'},sent=[];
 const request=async(url,{headers})=>{
  sent.push(headers.get('If-Match'));
  const status=sent.length===3?412:200;
  return Response.json({error:'Changed elsewhere'},{status,headers:{ETag:'"'+sent.length+'"'}});
 };
 const api=createWardrobeClient(()=>user,()=>assert.fail('A stale save must not sign out'),request);
 await api('/api/state');
 await api('/api/state',{method:'PUT'});
 await assert.rejects(api('/api/state',{method:'PUT'}),/Changed elsewhere/);
 await api('/api/inventory/refresh',{method:'POST'});
 await api('/api/mannequin');
 assert.deepEqual(sent,[null,'"1"','"2"','"2"',null]);
});

test('changing accounts discards late responses and blocks queued uploads for the old user',async()=>{
 let user={id:'first'},calls=0;
 const api=createWardrobeClient(()=>user,()=>assert.fail('New account should stay open'),async()=>{
  calls++;
  user={id:'second'};
  return Response.json({error:'Earlier session'},{status:401});
 });
 await assert.rejects(api('/api/state'),/account changed/);
 await assert.rejects(api('/api/images',{accountId:'first',method:'POST'}),/account changed/);
 assert.equal(calls,1);
});

test('a failed registry save cannot leave a live session or registered account in memory',async()=>{
 const accounts=new LocalAccounts({data:'.',root:'.'});
 accounts.saveRegistry=async()=>{throw Error('Disk unavailable');};
 await assert.rejects(accounts.session({id:'temporary'},{setHeader:()=>assert.fail()}),/Disk unavailable/);
 assert.deepEqual(accounts.registry,{version:1,users:[],sessions:[]});
});

test('malformed wardrobe identifiers and inherited palette properties are refused',()=>{
 const state=emptyWardrobe();
 state.items=[{id:'shirt',name:'Shirt',category:'Top',role:'base',color:'Blue',pattern:'Solid',
  favorite:false,colorVerified:true,formality:2,warmth:1,subcategory:'',tags:[],modes:['Casual'],src:'/media/seed-test.jpg'}];
 state.looks=[{id:'look',name:'Look',mode:'Casual',itemIds:['shirt']}];
 validateState(state);
 for(const patch of [{id:''},{id:'bad\nid'},{color:'constructor'},{color:'__proto__'}]){
  assert.throws(()=>validateState({...state,items:[{...state.items[0],...patch}],looks:[]}),/invalid fields/);
 }
 assert.throws(()=>validateState({...state,looks:[...state.looks,...state.looks]}),/saved look/);
 assert.throws(()=>validateState({...state,looks:[{...state.looks[0],itemIds:['shirt','shirt']}]}),/saved look/);
});

test('decoded photo cache is bounded and never holds temporary import URLs',async t=>{
 const original=globalThis.Image;
 t.after(()=>{clearPhotoCache();if(original)globalThis.Image=original;else delete globalThis.Image;});
 globalThis.Image=class{set src(value){queueMicrotask(()=>this.onload());}};
 assert.notEqual(await loadPhoto('blob:import'),await loadPhoto('blob:import'));
 const first=await loadPhoto('/media/first.png');
 assert.equal(first,await loadPhoto('/media/first.png'));
 for(let n=0;n<16;n++)await loadPhoto('/media/'+n+'.png');
 assert.notEqual(first,await loadPhoto('/media/first.png'));
});

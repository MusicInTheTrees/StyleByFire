// Keep the revision bound to the loaded account, including across queued saves.
export function createWardrobeClient(currentUser, sessionChanged, request=fetch){
 let owner=null,revision=null;
 return async function api(url,options={}){
  const user=currentUser();
  const authenticated=!url.startsWith('/api/auth');
  const state=url==='/api/state'||url==='/api/inventory/refresh';
  const headers=new Headers(options.headers);
  const changed=()=>Error('The account changed. Reopen your wardrobe.');
  if(authenticated){
   if(!user||(options.accountId&&options.accountId!==user.id))throw changed();
   headers.set('X-StyleByFire-Account',user.id);
   if(state&&options.method&&options.method!=='GET'&&owner===user&&revision){
    headers.set('If-Match',revision);
   }
  }
  const res=await request(url,{...options,headers});
  const data=await res.json();
  if(user!==currentUser())throw changed();
  if(!res.ok){
   if(authenticated&&(res.status===401||res.status===409))sessionChanged(data.error);
   throw Error(data.error||'The local app could not complete that action.');
  }
  if(state){
   owner=user;
   revision=res.headers.get('ETag');
  }
  return data;
 };
}

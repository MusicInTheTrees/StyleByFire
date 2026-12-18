import {mkdir,rename,unlink,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';

// Publish only a fully written document. Unique temporary names also isolate CLI writes.
export async function atomicJSON(file,value){
 await mkdir(path.dirname(file),{recursive:true});
 const temporary=file+'.'+randomUUID()+'.tmp';
 try{
  await writeFile(temporary,JSON.stringify(value,null,2),{flag:'wx',mode:0o600,flush:true});
  await rename(temporary,file);
 }finally{await unlink(temporary).catch(()=>{});}
}

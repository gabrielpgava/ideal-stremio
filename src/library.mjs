// O índice guarda só referências. A disponibilidade e os arquivos continuam sendo consultados ao vivo.
import {createHash,randomBytes} from 'node:crypto';
import {readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const valid=x=>typeof x?.hash==='string'&&/^[a-f\d]{40}$/i.test(x.hash)&&
  Number.isSafeInteger(x.id)&&x.id>0&&typeof x.download_finished==='boolean';
const ttl=10*60*1000;
export function libraryIndex(directory,clock) {
  const path=directory&&join(directory,'library.local.json');
  let current,loading;
  function clear(){
    current=loading=undefined;
    if(path)rmSync(path,{force:true});
  }
  function remember(hash,id){
    if(!current)return; // Sem uma lista completa, a próxima ficha faz a primeira sincronização.
    const old=current.items.get(hash);
    if(old?.id===id&&old.download_finished)return;
    current.items.set(hash,{hash,id,download_finished:true});
    save(current);
  }
  async function refresh(owner,page,guard){
    const items=new Map(),limit=100;
    for(let offset=0;;offset+=limit){
      const rows=await page({offset,limit,files:false});
      guard();
      if(!Array.isArray(rows)||rows.length>limit||!rows.every(valid))throw Error('Página inválida');
      const before=items.size;
      for(const row of rows){
        const hash=row.hash.toLowerCase();
        if(!items.has(hash)||row.download_finished)
          items.set(hash,{hash,id:row.id,download_finished:row.download_finished});
      }
      if(rows.length<limit)break;
      if(items.size===before)throw Error('Página repetida');
    }
    const next={owner,at:clock(),items};
    save(next);
    current=next;
    return items;
  }
  function save({owner,at,items}){
    if(path){
      const tmp=path+'.'+randomBytes(6).toString('hex');
      try{
        writeFileSync(tmp,JSON.stringify({owner,at,rows:[...items.values()]}),{mode:0o600,flag:'wx'});
        renameSync(tmp,path);
      }finally{rmSync(tmp,{force:true});}
    }
  }
  function list(key,rev,page,guard,force=false){
    const owner=createHash('sha256').update('library/'+key).digest('hex');
    if(loading?.rev===rev)return loading.work;
    if(!current&&path&&!force){
      try{
        const saved=JSON.parse(readFileSync(path,'utf8'));
        if(saved.owner===owner&&Array.isArray(saved.rows)&&saved.rows.every(valid))
          current={owner,at:saved.at,items:new Map(saved.rows.map(x=>[x.hash,x]))};
      }catch{ /* Reconstruir na próxima consulta. */ }
    }
    if(!force&&current?.owner===owner&&current.at<=clock()&&clock()-current.at<ttl)return current.items;
    const work=refresh(owner,page,guard).finally(()=>{if(loading?.work===work)loading=undefined;});
    loading={rev,work};
    return work;
  }
  return {list,clear,remember};
}

import {mkdirSync,readFileSync,writeFileSync,renameSync,statfsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';

const keyPattern=/^(?:movie\/tt\d{5,12}|series\/tt\d{5,12}:[1-9]\d{0,2}:[1-9]\d{0,3})$/;
const maxOutputLength=8*1024*1024;

// Só a fila pública grava aqui. Aberturas de fichas e dados de conta ficam fora deste índice.
export function catalogCache(directory){
  const root=join(directory,'catalog-v1');
  const pathFor=key=>{
    if(!keyPattern.test(key))throw Error('Ficha inválida');
    const [type,id]=key.split('/');
    return join(root,id.split(':')[0].slice(-2),type+'-'+id+'.gz');
  };
  function write(path,data){
    const tmp=path+'.tmp';
    writeFileSync(tmp,data,{mode:0o600});
    renameSync(tmp,path);
  }
  const cursor=join(root,'progress.json');
  return {
    space(){
      const {bavail,bsize,blocks,files,ffree}=statfsSync(directory);
      return bavail*bsize>1024**3&&bavail>blocks*0.1&&(!files||ffree>files*0.1);
    },
    load(){
      try{
        const state=JSON.parse(readFileSync(cursor,'utf8'));
        if(Number.isSafeInteger(state.turn)&&Number.isSafeInteger(state.processed)&&
          [state.movie,state.series].every(p=>Number.isSafeInteger(p.offset)&&p.offset>=0&&
            Array.isArray(p.pending)&&p.pending.every(t=>/^tt[0-9]{5,12}$/.test(t.imdb))))return state;
      }catch{ /* Primeira execução ou progresso ilegível. */ }
    },
    checkpoint(state){
      mkdirSync(root,{recursive:true,mode:0o700});
      write(cursor,JSON.stringify(state));
    },
    store(key,batches){
      const path=pathFor(key);
      const data=JSON.stringify({key,at:Date.now(),batches});
      if(Buffer.byteLength(data)>maxOutputLength)throw Error('Índice grande demais');
      mkdirSync(dirname(path),{recursive:true,mode:0o700});
      write(path,gzipSync(data,{level:1}));
    },
    read(key){
      try{
        const data=gunzipSync(readFileSync(pathFor(key)),{maxOutputLength});
        const item=JSON.parse(data);
        if(item.key!==key||!Number.isSafeInteger(item.at)||!Array.isArray(item.batches)||
          !item.batches.every(b=>Array.isArray(b.streams)&&b.streams.every(s=>
            /^[a-f0-9]{40}$/.test(s.infoHash)&&!s.url&&!s.ytId&&!s.externalUrl)))return;
        // Dados antigos aceleram a primeira resposta enquanto a busca pública é renovada.
        return {batches:item.batches,until:item.at+600000,valid:Date.now()+3600000};
      }catch{return;}
    }
  };
}

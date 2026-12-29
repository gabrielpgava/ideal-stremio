// Apenas metadados públicos. Não acessa a conta nem gera tickets.
import {resolveTitle} from '../src/native.mjs';
import {indexes} from '../src/indexes.mjs';
import {classify} from '../src/filter.mjs';

for(const id of process.argv.slice(2,8)){
  if(!/^tt\d{5,12}(:\d{1,3}:\d{1,4})?$/.test(id)) continue;
  const media=await resolveTitle(fetch,id.includes(':')?'series':'movie',id).catch(()=>null);
  if(!media){console.log('Título indisponível',id);continue;}
  const seen=new Set();
  console.log(id,'Antes do cache e da confirmação de áudio');
  const batches=await indexes(async (url,opts)=>{
    try {
      const r=await fetch(url,opts);
      if(!r.ok)console.log(url.hostname,'HTTP',r.status);
      return r;
    } catch(e) {
      console.log(url.hostname,'indisponível');
      throw e;
    }
  },media,true).catch(()=>[]);
  if(!batches.length)console.log('Nenhum índice respondeu');
  for(const {label,streams} of batches){
    const before=seen.size;
    for(const s of streams)seen.add(s.infoHash);
    const dub=streams.filter(s=>classify(s).kind==='dub').length;
    const dual=streams.filter(s=>s._checkTitle).length;
    console.log(label,'candidatos',streams.length,'dublagem anunciada',dub,
      'duplo sem idioma',dual,'novos',seen.size-before);
  }
  console.log('Total sem duplicatas',seen.size);
}

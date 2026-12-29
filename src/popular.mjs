import {get,airedEpisodes} from './indexes.mjs';

const minute=60000;
async function ranking(request,type,limit){
  const {metas}=await get(request,'https://cinemeta-catalogs.strem.io/top/catalog/'+type+'/top.json');
  const ids=metas.filter(m=>m?.type===type&&/^tt\d{5,12}$/.test(m.id)&&
    (!m.released||Date.parse(m.released)<=Date.now())).map(m=>m.id);
  return [...new Set(ids)].slice(0,limit);
}

// Uma fila por servidor. Só os resultados públicos dos índices são compartilhados.
export function popularService(request,prepare,segments,log=console.log){
  const cache=new Map(),queue=[];
  let timer,stopped=false,next=0,success=0;
  async function tick(){
    if(stopped)return;
    if(!queue.length){
      for(const [key,item] of cache)if(item.valid<=Date.now())cache.delete(key);
      const [movies,series]=await Promise.all(['movie','series'].map((type,i)=>
        ranking(request,type,i?5:10).catch(()=>[])));
      next=Date.now()+20*minute;
      success=0;
      for(let i=0;i<10;i++){
        if(movies[i])queue.push(movies[i]);
        if(series[i])queue.push({imdb:series[i]});
      }
      log('Populares: '+movies.length+' filmes e '+series.length+' séries na fila.');
    }
    let id=queue.shift();
    if(id?.imdb){
      const ids=await airedEpisodes(request,id.imdb).catch(()=>[]);
      id=ids.at(-1);
      if(ids.length>1)queue.push(ids[0]);
    }
    if(id&&!stopped){
      const type=id.includes(':')?'series':'movie';
      const batches=await prepare(type,id);
      if(batches?.some(b=>b.streams.length)){
        cache.set(type+'/'+id,{batches,valid:Date.now()+45*minute});
        if(++success===1)log('Populares: primeira ficha preparada.');
        if(type==='series'&&!stopped)await segments(id);
      }
    }
  }
  async function run(){
    try{await tick();}catch{ /* Uma fonte indisponível não interrompe a fila. */ }
    if(stopped)return;
    if(!queue.length)log('Populares: '+success+' fichas preparadas no ciclo.');
    timer=setTimeout(run,queue.length?20000:Math.max(minute,next-Date.now())).unref();
  }
  return {
    start(){timer=setTimeout(run,5000).unref();},
    stop(){stopped=true;clearTimeout(timer);},
    read(key){const entry=cache.get(key);if(entry?.valid>Date.now())return entry;}
  };
}

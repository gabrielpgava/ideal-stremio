import {get,airedEpisodes,seasonEpisodes} from './indexes.mjs';
import {catalogCache} from './catalog-cache.mjs';

const minute=60000;
async function ranking(request,type,skip=0){
  const suffix=skip?'/skip='+skip:'';
  const {metas,hasMore}=await get(request,'https://cinemeta-catalogs.strem.io/top/catalog/'+type+'/top'+suffix+'.json');
  const ids=metas.filter(m=>m?.type===type&&/^tt\d{5,12}$/.test(m.id)&&
    (!m.released||Date.parse(m.released)<=Date.now())).map(m=>m.id);
  return {ids:[...new Set(ids)],next:metas.length&&hasMore!==false?skip+metas.length:0};
}

const lane=()=>({offset:0,pending:[],after:0});
export function catalogWalk(request,disk,log){
  const state=disk.load()??{movie:lane(),series:lane(),turn:0,processed:0};
  async function step(visit){
    let type=state.turn++%4===0?'movie':'series';
    if(!state[type].pending.length&&state[type].after>Date.now())type=type==='movie'?'series':'movie';
    const page=state[type];
    if(!page.pending.length){
      if(page.after>Date.now())return;
      const {ids,next}=await ranking(request,type,page.offset);
      page.offset=next;
      page.after=next?0:Date.now()+60*minute;
      page.pending=ids.map(imdb=>({imdb}));
    }
    const task=page.pending[0];
    if(task){
      let retry=false;
      try{
        if(type==='series'&&!task.episodes){
          const ids=await airedEpisodes(request,task.imdb,task);
          task.episodes=ids.length?[ids.at(-1),...ids.slice(0,-1)]:[];
        }
        if(task.seasons?.length&&!task.episodes.length){
          task.episodes=await seasonEpisodes(request,task.imdb,task.seasons[0]);
          task.seasons.shift();
        }
        const id=type==='movie'?task.imdb:task.episodes[0];
        if(id){
          if(!await visit(id))return;
          state.processed++;
          const now=Date.now();
          state.since??=now;
          state.recent=(state.recent??[]).filter(at=>at>now-60*minute);
          state.recent.push(now);
          task.failures=0;
          task.episodes?.shift();
        }
      }catch{
        task.failures=(task.failures??0)+1;
        retry=task.failures<3;
        if(!retry){
          if(task.episodes?.length)task.episodes.shift();
          else task.seasons?.shift();
          task.failures=0;
          log('Catálogo: ficha adiada para a próxima passagem.');
        }
      }
      page.pending.shift();
      if(retry||task.episodes?.length||task.seasons?.length)page.pending.push(task);
    }
    disk.checkpoint(state);
    if(task&&(state.processed===1||state.processed%100===0))
      log('Catálogo: '+state.processed+' fichas percorridas.');
  }
  return step;
}

// Uma fila por servidor. Só os resultados públicos dos índices são compartilhados.
export function popularService(request,prepare,segments,log=console.log,directory){
  const cache=new Map(),queue=[];
  const disk=directory&&catalogCache(directory);
  const walk=disk&&catalogWalk(request,disk,log);
  let timer,stopped=false,next=0,success=0,turn=0;
  async function visit(id,hot=false){
    if(stopped)return false;
    const type=id.includes(':')?'series':'movie',key=type+'/'+id;
    if(!hot&&cache.get(key)?.valid>Date.now())return true;
    const batches=await prepare(type,id);
    if(!batches)return false;
    if(batches.some(b=>b.streams.length)){
      if(hot){
        cache.set(key,{batches,valid:Date.now()+45*minute});
        if(++success===1)log('Populares: primeira ficha preparada.');
      }
      disk?.store(key,batches);
      if(hot&&type==='series'&&!stopped)await segments(id);
    }
    return true;
  }
  async function tick(){
    if(!queue.length&&Date.now()>=next){
      for(const [key,item] of cache)if(item.valid<=Date.now())cache.delete(key);
      const [movies,series]=await Promise.all(['movie','series'].map((type,i)=>
        ranking(request,type).then(page=>page.ids.slice(0,i?5:10)).catch(()=>[])));
      next=Date.now()+20*minute;
      success=0;
      for(let i=0;i<10;i++){
        if(movies[i])queue.push(movies[i]);
        if(series[i])queue.push({imdb:series[i]});
      }
      log('Populares: '+movies.length+' filmes e '+series.length+' séries na fila.');
    }
    if(walk&&(!queue.length||turn++%3===2))return walk(visit);
    let id=queue.shift();
    if(id?.imdb){
      const ids=await airedEpisodes(request,id.imdb).catch(()=>[]);
      id=ids.at(-1);
      if(ids.length>1)queue.push(ids[0]);
    }
    if(id)await visit(id,true);
    if(!queue.length)log('Populares: '+success+' fichas preparadas no ciclo.');
  }
  async function run(){
    if(stopped)return;
    let delay=20000;
    try{
      if(disk&&!disk.space()){
        delay=10*minute;
        log('Catálogo: pausa por espaço insuficiente.');
      }else await tick();
    }catch{log('Catálogo: consulta incompleta. A fila continuará.');}
    if(stopped)return;
    timer=setTimeout(run,walk||queue.length?delay:Math.max(minute,next-Date.now())).unref();
  }
  return {
    start(){timer=setTimeout(run,5000).unref();},
    stop(){stopped=true;clearTimeout(timer);},
    read(key){const entry=cache.get(key);return entry?.valid>Date.now()?entry:disk?.read(key);}
  };
}

// Native provider: keep all discovery independent of other Stremio addons.
import { classify,selectStreams,eligible,selectedQuality } from './filter.mjs';
import {get,localized,indexes,sintelPT,matches,airedEpisodes} from './indexes.mjs';
import {episodeMatch,filename} from './episodes.mjs';
export {matches} from './indexes.mjs';

export const feature = {
  type:'movie', genres:['Animação','Fantasia','Aventura'], runtime:'15 min', id:'tt1727587', name:'Sintel', releaseInfo:'2010',
  poster:'https://images.metahub.space/poster/small/tt1727587/img',
  description:'Depois de salvar um filhote de dragão, Sintel cruza um mundo de gelo e ruínas para reencontrá-lo. Um curta de fantasia da Blender Foundation. Escolha Dublado ou Legendado na lista de reprodução.'
};

export async function resolveTitle(request,type,id,share=(_,run)=>run()) {
  const [imdb,season,episode]=id.split(':');
  if (!/^tt[0-9]{5,12}$/.test(imdb)) return null;
  if (type==='series' && (!season || !episode)) return null;
  if (id===feature.id && type==='movie') return {name:feature.name,year:2010,imdb};
  const [entry,translation]=await Promise.all([
    share('title',async()=>(await get(request,'https://v3.sg.media-imdb.com/suggestion/t/'+imdb+'.json')).d?.find(x=>x.id===imdb)),
    share('aliases',()=>localized(request,imdb)).catch(()=>({aliases:[]}))
  ]);
  if (!entry?.l || !Number.isInteger(entry.y) || entry.l.length>185) return null;
  const aliases=[...translation.aliases],original=translation.original;
  const translations={tt33043892:'Dexter: Ressurreição',tt0111161:'Um Sonho de Liberdade'};
  if(translations[imdb]) aliases.unshift(translations[imdb]);
  const item={name:entry.l,year:entry.y,imdb,aliases,original};
  if(type==='series') Object.assign(item,{season:+season,number:+episode,
    episode:'S'+String(+season).padStart(2,'0')+'E'+String(+episode).padStart(2,'0')});
  return item;
}

function openFilm() {
  return [
    {label:'Blender Foundation • 2048×872',streams:[{
      title:'Legendado',url:'https://archive.org/download/Sintel/sintel-2048-stereo.mp4',
      subtitles:[sintelPT],
      behaviorHints:{filename:'sintel-2048-stereo.mp4',videoSize:282690045}
    }]},
    {label:'Sintel • PT-BR',streams:[
      {title:'Dublado 1080p',ytId:'Jy6IuwwCoXM'},
      {title:'Dublado 1080p',externalUrl:'https://www.youtube.com/watch?v=Jy6IuwwCoXM'}
    ]},
    {label:'Sintel • Legendas em português',streams:[
      {title:'Legendado',ytId:'LOU8LB_VhRI'},
      {title:'Legendado',externalUrl:'https://www.youtube.com/watch?v=LOU8LB_VhRI'}
    ]}
  ];
}

export function nativeResolver(request=fetch,torbox,shelf,popular) {
  const cache=new Map(), pending=new Map(), series=new Map();
  // Cache only shared metadata. Episode matching and TorBox file checks run for each id.
  function shared(imdb){
    let group=series.get(imdb);
    if(!group||group.until<=Date.now()){
      if(series.size>=8&&!group)series.delete(series.keys().next().value);
      group={until:Date.now()+600000,rows:new Map()};
      series.set(imdb,group);
    }
    return (key,load)=>{
      const {rows}=group;
      if(rows.get(key)?.until>Date.now())return rows.get(key).work;
      const entry={until:group.until};
      entry.work=load().then(data=>{
        if(!data||data.length===0)entry.until=Date.now()+30000;
        return data;
      }).catch(err=>{rows.delete(key);throw err;});
      rows.set(key,entry);
      return entry.work;
    };
  }
  async function fetchBatches(type,id) {
    const share=torbox&&type==='series'?shared(id.split(':')[0]):undefined;
    const media = await resolveTitle(request,type,id,share);
    if (!media) return [];
    return indexes(request,media,!!torbox,share);
  }
  function lookup(type,id,mode) {
    const key = type+'/'+id;
    let cached=cache.get(key);
    if(torbox&&mode&&!cached){
      const ready=popular?.(key);
      if(ready){
        if(cache.size>=96)cache.delete(cache.keys().next().value);
        cached={...ready,until:Math.min(ready.valid,ready.until??Date.now()+600000),empty:new Set()};
        cache.set(key,cached);
      }
    }
    if (cached?.until>Date.now()) return cached.batches;
    const previous=cached?.valid>Date.now()?cached.batches:null;
    if (!pending.has(key)) {
      if (pending.size>=4) {
        if(previous)return previous;
        throw Error('Servidor ocupado');
      }
      const work=fetchBatches(type,id).then(batches=>{
        const found=batches.some(b=>b.streams.length);
        if(!found&&previous) {
          cached.until=Math.min(cached.valid,Date.now()+30000);
          return previous;
        }
        cache.delete(key);
        if (cache.size>=96) cache.delete(cache.keys().next().value);
        cache.set(key,{batches,until:Date.now()+(found?600000:30000),valid:found?Date.now()+3600000:0,empty:new Set()});
        return batches;
      }).catch(err=>{
        if(!previous)throw err;
        cached.until=Math.min(cached.valid,Date.now()+30000);
        return previous;
      }).finally(()=>pending.delete(key));
      pending.set(key,work);
    }
    // Reuse only index metadata. Every stream request still checks the actual files.
    return previous&&mode&&!cached.empty.has(mode)?previous:pending.get(key);
  }
  const queue=[];
  let warming=false,timer,nextBackground=0;
  async function warm(ids,priority) {
    if(torbox?.status().state!=='ready'){queue.length=0;return;}
    for(const id of ids){
      const type=id.includes(':')?'series':'movie';
      if(id===feature.id||pending.has(type+'/'+id)||cache.get(type+'/'+id)?.until>Date.now())continue;
      const queued=queue.find(x=>x.id===id);
      if(queued)queued.priority=Math.max(priority,queued.priority);
      else queue.push({type,id,priority});
    }
    queue.sort((a,b)=>b.priority-a.priority).splice(32);
    if(warming)return;
    clearTimeout(timer);
    warming=true;
    try {
      while(queue.length){
        if(torbox.status().state!=='ready'){queue.length=0;break;}
        const delay=queue[0].priority<0?nextBackground-Date.now():0;
        if(pending.size>=3||delay>0){
          timer=setTimeout(()=>warm([],0),Math.max(500,delay)).unref();
          break;
        }
        const {type,id}=queue.shift();
        if(pending.has(type+'/'+id)||cache.get(type+'/'+id)?.until>Date.now())continue;
        if(type==='series')nextBackground=Date.now()+5000;
        try {await lookup(type,id);} catch { /* A ficha pode tentar de novo. */ }
      }
    } finally {warming=false;}
  }
  async function prepareSeries(id,onPlay=false){
    if(!/^tt\d{5,12}:[1-9]\d{0,2}:[1-9]\d{0,3}$/.test(id)||torbox?.status?.().state!=='ready')return;
    const [imdb,season,number]=id.split(':');
    const ids=await shared(imdb)('episodes',()=>airedEpisodes(request,imdb).catch(()=>[]));
    if(!ids.length&&onPlay&&+number<9999)return warm([[imdb,season,+number+1].join(':')],2);
    const pos=ids.indexOf(id);
    if(pos<0||torbox.status().state!=='ready')return;
    // Keep the full calendar, but pace expensive searches around the current episode.
    const next=ids.slice(pos+1);
    if(next.length)void warm([next[0]],2);
    void warm([...next.slice(1),...ids.slice(0,pos).reverse()].slice(0,24),-1);
  }
  async function resolve(type,id,options){
    const fixed = type==='movie' && id===feature.id ? openFilm() : [];
    if (fixed.length && options.ceiling<872) fixed.shift();
    if(type==='movie'&&shelf) {
      const streams=shelf.streams(id);
      if(streams.length) fixed.push({label:'The Pirate Bay',streams});
    }
    const [,season,number]=id.split(':');
    options={...options,episodes:type==='series',episode:season&&number?'T'+Number(season)+' E'+Number(number):''};
    const report=options.diagnose?{cached:new Set(),warm:cache.get(type+'/'+id)?.until>Date.now()}:null;
    const registered=torbox?.registeredMedia?.(id);
    let dynamic,searchError;
    try { dynamic=await lookup(type,id,options.mode); }
    catch(err) { searchError=err; dynamic=[]; }
    const recovered=new Set();
    const saved=await registered;
    if(saved?.length){
      const media=dynamic.find(b=>b.streams[0]?._media)?.streams[0]._media??
          await resolveTitle(request,type,id,shared(id.split(':')[0])).catch(()=>null);
      if(media){
        const indexed=new Set([...fixed,...dynamic].flatMap(b=>b.streams.map(s=>s.infoHash)));
        const streams=saved.filter(s=>!indexed.has(s.infoHash)).map(s=>({
          ...s,_checkTitle:media,_original:media.original
        }));
        for(const s of saved)recovered.add(s.infoHash);
        if(streams.length)fixed.push({label:'TorBox',streams});
      }
    }
    if(searchError&&!fixed.length)throw searchError;
    let batches=[...fixed,...dynamic];
    if (!torbox) return selectStreams(batches,options);
    const inspect=batches.flatMap(b=>b.streams.filter(x=>x.infoHash));
    const hashes=[...recovered,...inspect.sort((a,b)=>Number(!!b._pack)-Number(!!a._pack)||
      Number(!!a._unverified)-Number(!!b._unverified)||b._seeds-a._seeds).map(x=>x.infoHash)];
    const files=await torbox.inspect([...new Set(hashes)],id,report);
    if(options.analyze&&type==='series')void prepareSeries(id);
    batches=batches.map(b=>({...b,streams:b.streams.flatMap(s=>{
      if(!s.infoHash)return [s];
      const f=files.get(s.infoHash);
      if(!f||s._registeredSize!=null&&+f.size!==s._registeredSize) return [];
      if(s._checkTitle&&(type==='series'?episodeMatch(filename(f),s._checkTitle)!=='episode':
        !matches(filename(f),s._checkTitle)))return [];
      const name=f.short_name??f.name??f.filename;
      const item={...s,_sizeBytes:f.size??s._sizeBytes,behaviorHints:{filename:name}};
      if(s._unverified&&classify(item).kind!=='unknown') {
        if(classify(item).kind==='leg'&&!/legendad|pt[. _-]?br/i.test(name)) return [s];
        delete item._unverified;
      }
      return [item];
    })}));
    if(torbox.annotate) batches=torbox.annotate(batches,id);
    if(report){
      if(hashes.length&&!report.complete)throw Error('Consulta incompleta');
      const count=items=>new Set(items.map(x=>x.infoHash).filter(Boolean)).size;
      const summary=(before,after)=>({
        candidates:count(before),cached:count(before.filter(s=>report.cached.has(s.infoHash))),
        safe:count(before.filter(s=>files.has(s.infoHash))),matched:count(after),
        dual:count(after.filter(s=>classify(s).dual)),analyzed:count(after.filter(s=>s._audio))
      });
      return {warm:report.warm,total:summary(inspect,batches.flatMap(b=>b.streams)),
        sources:[...fixed,...dynamic].map((b,i)=>({label:b.label,...summary(b.streams,batches[i].streams)}))
          .filter(b=>b.candidates)};
    }
    if(options.analyze&&id!==feature.id&&torbox.automatic){
      const candidates=new Map();
      for(const {streams} of batches)for(const s of streams){
        const hash=s.infoHash,file=files.get(hash);
        if(!file||!s._media||s._audio)continue;
        const name=filename(file);
        if(type==='series'?episodeMatch(name,s._media)!=='episode':!matches(name,s._media))continue;
        const {height,dual,kind}=classify(s);
        if(!eligible({height,dual},s,options)||(!selectedQuality(height,options)&&
          !(options.fallback&&height>0&&height<options.preferred)))continue;
        const priority=dual&&s._checkTitle?3:kind!=='unknown'?2:dual?1:0;
        if((candidates.get(hash)?.priority??-1)>=priority)continue;
        candidates.set(hash,{hash,expected:file,allowNew:priority>0,priority,seeds:s._seeds});
      }
      void torbox.automatic(id,[...candidates.values()].sort((a,b)=>b.priority-a.priority||b.seeds-a.seeds));
    }
    const result=selectStreams(batches,{...options,cached:new Set(files.keys()),
      playback:(hash,strict)=>options.preview?'preview':torbox.ticket(hash,id,options.origin,strict,files.get(hash),recovered.has(hash))})
      .filter(s=>!s.infoHash&&!s.externalUrl);
    const entry=cache.get(type+'/'+id);
    if(!result.length&&entry?.batches===dynamic){
      entry.empty.add(options.mode);
      entry.until=Math.min(entry.until,Date.now()+30000);
    }
    return result;
  }
  resolve.preparePublic=async(type,id)=>{
    if(pending.size>=2||warming)return;
    return lookup(type,id);
  };
  resolve.warm=warm;
  resolve.prepareSeries=prepareSeries;
  return resolve;
}

// Native provider: keep all discovery independent of other Stremio addons.
import { classify,selectStreams } from './filter.mjs';
import {get,localized,indexes,sintelPT} from './indexes.mjs';
export {matches} from './indexes.mjs';

export const feature = {
  type:'movie', genres:['Animação','Fantasia','Aventura'], runtime:'15 min', id:'tt1727587', name:'Sintel', releaseInfo:'2010',
  poster:'https://images.metahub.space/poster/small/tt1727587/img',
  description:'Depois de salvar um filhote de dragão, Sintel cruza um mundo de gelo e ruínas para reencontrá-lo. Um curta de fantasia da Blender Foundation. Escolha Dublado ou Legendado na lista de reprodução.'
};

export async function resolveTitle(request,type,id) {
  const [imdb,season,episode]=id.split(':');
  if (!/^tt[0-9]{5,12}$/.test(imdb)) return null;
  if (type==='series' && (!season || !episode)) return null;
  if (id===feature.id && type==='movie') return {name:feature.name,year:2010,imdb};
  const [result,aliases]=await Promise.all([
    get(request,'https://v3.sg.media-imdb.com/suggestion/t/'+imdb+'.json'),
    localized(request,imdb).catch(()=>[])
  ]);
  const entry=result.d?.find(x=>x.id===imdb);
  if (!entry?.l || !Number.isInteger(entry.y) || entry.l.length>185) return null;
  const translations={tt33043892:'Dexter: Ressurreição',tt0111161:'Um Sonho de Liberdade'};
  if(translations[imdb]) aliases.unshift(translations[imdb]);
  const item={name:entry.l,year:entry.y,imdb,aliases};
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

export function nativeResolver(request=fetch,torbox,shelf) {
  const cache=new Map(), pending=new Map();
  async function fetchBatches(type,id) {
    const media = await resolveTitle(request,type,id);
    if (!media) return [];
    return indexes(request,media);
  }
  function lookup(type,id) {
    const key = type+'/'+id;
    const cached=cache.get(key);
    if (cached?.until>Date.now()) return cached.batches;
    if (pending.has(key)) return pending.get(key);
    if (pending.size>=4) throw Error('Servidor ocupado');
    const work=fetchBatches(type,id).then(batches=>{
      if (cache.size>=96) cache.delete(cache.keys().next().value);
      cache.set(key,{batches,until:Date.now()+(batches.some(b=>b.streams.length)?600000:60000)});
      return batches;
    }).finally(()=>pending.delete(key));
    pending.set(key,work);
    return work;
  }
  return async (type,id,options)=>{
    const fixed = type==='movie' && id===feature.id ? openFilm() : [];
    if (fixed.length && options.ceiling<872) fixed.shift();
    if(type==='movie'&&shelf) {
      const streams=shelf.streams(id);
      if(streams.length) fixed.push({label:'The Pirate Bay',streams});
    }
    options={...options,episodes:type==='series'};
    let dynamic;
    try { dynamic=await lookup(type,id); }
    catch(err) { if (!fixed.length) throw err; dynamic=[]; }
    let batches=[...fixed,...dynamic];
    if (!torbox) return selectStreams(batches,options);
    if(type==='series') {
      const inspect=batches.flatMap(b=>b.streams.filter(x=>x._pack||x._unverified));
      if(inspect.length) {
        const files=await torbox.inspect(inspect.sort((a,b)=>Number(!!b._pack)-Number(!!a._pack))
          .map(x=>x.infoHash),id);
        batches=batches.map(b=>({...b,streams:b.streams.flatMap(s=>{
          const f=files.get(s.infoHash);
          if(!f) return s._pack?[]:[s];
          const name=f.short_name??f.name??f.filename;
          const item={...s,_sizeBytes:f.size??s._sizeBytes,behaviorHints:{filename:name}};
          if(s._unverified&&classify(item).kind!=='unknown') {
            if(classify(item).kind==='leg'&&!/legendad|pt[. _-]?br/i.test(name)) return [s];
            delete item._unverified;
          }
          return [item];
        })}));
      }
    }
    if(torbox.annotate) batches=torbox.annotate(batches,id);
    const possible=selectStreams(batches,{...options,includeZero:true,maxPerGroup:40});
    const hashes=possible.filter(s=>s.infoHash).map(s=>s.infoHash);
    const cached=await torbox.cached(hashes);
    return selectStreams(batches,{...options,cached,
      playback:(hash,strict)=>torbox.ticket(hash,id,options.origin,strict)});

  };
}

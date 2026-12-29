// Native provider: keep all discovery independent of other Stremio addons.
import { selectStreams, classify } from './filter.mjs';

export const feature = {
  type:'movie', id:'tt1727587', name:'Sintel', releaseInfo:'2010',
  poster:'https://images.metahub.space/poster/small/tt1727587/img',
  description:'Curta de animação do projeto Durian, Blender Foundation. Escolha a versão dublada ou legendada.'
};

const words = s => String(s).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim();

async function json(request,url) {
  const response = await request(url,{redirect:'error',signal:AbortSignal.timeout(3500),
    headers:{accept:'application/json','user-agent':'IdealStremio/0.2 (personal media client)'}});
  if (!response.ok || !response.body) throw Error('Fonte indisponível');
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > 1600000) throw Error('Resposta excede o limite');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function resolveTitle(request,type,id) {
  const [imdb,season,episode]=id.split(':');
  if (!/^tt[0-9]{5,12}$/.test(imdb)) return null;
  if (type==='series' && (!season || !episode)) return null;
  if (id===feature.id && type==='movie') return {name:feature.name,year:2010};
  const u = new URL('https://v3.sg.media-imdb.com/suggestion/t/'+imdb+'.json');
  const entry = (await json(request,u)).d?.find(x=>x.id===imdb);
  if (!entry?.l || !Number.isInteger(entry.y) || entry.l.length>185) return null;
  const item={name:entry.l,year:entry.y};
  if (type==='series') item.episode='S'+season.padStart(2,'0')+'E'+episode.padStart(2,'0');
  return item;
}

// Packs need file-level metadata. Reject them instead of playing the largest episode.
export function matches(title,media) {
  const text = words(title);
  const prefix = words(media.name);
  if (!prefix || !text.startsWith(prefix+' ')) return false;
  const rest = text.slice(prefix.length+1);
  if (/\b(?:trailer|sample|bonus|collection|pack|complete|soundtrack|ost|camrip|hdcam|telesync|xxx)\b/.test(rest)) return false;
  if (!media.episode) return rest.startsWith(media.year+' ') && !/\bs\d+e\d+\b/.test(rest);
  const suffix = rest.replace(new RegExp('^'+media.year+' '),'');
  return suffix.startsWith(media.episode.toLowerCase()+' ') &&
    !/\b(?:e\d+|s\d+e\d+)\b/.test(suffix.slice(media.episode.length));
}

export async function searchIndex(request,media) {
  const u = new URL('https://api.knaben.org/v2/search');
  u.search = new URLSearchParams({q:media.name+' '+(media.episode??media.year),
    c:media.episode?'2000000':'3000000',o:'seeders',s:'100'}).toString();
  const data = await json(request,u);
  if (!Array.isArray(data?.hits)) throw Error('Resultado inválido');
  const streams=[];
  for (const hit of data.hits) {
    if (typeof hit?.title!=='string' || !matches(hit.title,media) || !(hit.seeders>0) ||
      !/^[a-f0-9]{40}$/i.test(hit.hash) || hit.unsafe || hit.xxx) continue;
    const title=hit.title.slice(0,500);
    const candidate={title,infoHash:hit.hash.toLowerCase(),_sizeBytes:hit.bytes,
      behaviorHints:{filename:title}};
    // A generic foreign SUBBED tag does not establish Portuguese subtitles.
    if (media.name===feature.name && media.year===2010 && !media.episode &&
        /^sintel\s+\(2010\)\s+720p\s+brrip\s+x264\s*-yts$/i.test(title)) {
      candidate.title+=' • Legendado';
      candidate.subtitles=[sintelPT];
    }
    const info=classify(candidate);
    if (info.kind==='unknown') continue;
    if (info.kind==='leg' && !/\blegendad[oa]s?\b|\bpt[. _-]?br\b|\bleg\b/i.test(candidate.title)) continue;
    streams.push(candidate);
  }
  return streams;
}

const sintelPT = {id:'sintel-pt',lang:'por',url:'https://durian.blender.org/wp-content/content/subtitles/sintel_pt.srt'};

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

export function nativeResolver(request=fetch) {
  const cache=new Map(), pending=new Map();
  async function fetchBatches(type,id) {
    const media = await resolveTitle(request,type,id);
    if (!media) return [];
    const index = {label:'Ideal • Knaben',streams:await searchIndex(request,media)};
    return [index];
  }
  function lookup(type,id) {
    const key = type+'/'+id;
    const cached=cache.get(key);
    if (cached?.until>Date.now()) return cached.batches;
    if (pending.has(key)) return pending.get(key);
    if (pending.size>=4) throw Error('Servidor ocupado');
    const work=fetchBatches(type,id).then(batches=>{
      if (cache.size>=96) cache.delete(cache.keys().next().value);
      cache.set(key,{batches,until:Date.now()+600000});
      return batches;
    }).finally(()=>pending.delete(key));
    pending.set(key,work);
    return work;
  }
  return async (type,id,options)=>{
    const fixed = type==='movie' && id===feature.id ? openFilm() : [];
    if (fixed.length && options.ceiling<872) fixed.shift();
    let dynamic;
    try { dynamic=await lookup(type,id); }
    catch(err) { if (!fixed.length) throw err; dynamic=[]; }
    return selectStreams([...fixed,...dynamic],options);
  };
}

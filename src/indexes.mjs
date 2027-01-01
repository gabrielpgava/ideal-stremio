import {filename,episodeFile,episodeMatch,suspicious} from './episodes.mjs';
import {classify} from './filter.mjs';

export function decodeTitle(title) {
  return String(title??'').slice(0,500).replace(/&#(\d{1,5});/g,(_,n)=>String.fromCharCode(+n))
    .replace(/&([a-z])(acute|grave|tilde|circ|cedil|uml);/gi,(_,c,tag)=>
      (c+({acute:'\u0301',grave:'\u0300',tilde:'\u0303',circ:'\u0302',cedil:'\u0327',uml:'\u0308'})[tag.toLowerCase()]).normalize())
    .replaceAll('&amp;','&').replaceAll('&ordf;','a').replaceAll('&nbsp;',' ').replace(/[\x00-\x1f]/g,' ');
}

export const sintelPT={id:'sintel-pt',lang:'por',url:'https://durian.blender.org/wp-content/content/subtitles/sintel_pt.srt'};
const words = s => String(s).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim();

export async function body(response,limit=1600000) {
  if (!response.body) throw Error('Sem resposta');
  const chunks=[];
  let length=0;
  for await (const chunk of response.body) {
    if ((length+=chunk.byteLength)>limit) throw new RangeError('Resposta excede o limite');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}
const cooldowns=new WeakMap();
export async function get(request,base,params={},format='json',timeout=2800) {
  const url=new URL(base);
  if(cooldowns.get(request)?.get(url.origin)>Date.now())throw Error('Fonte em pausa');
  url.search=new URLSearchParams(params).toString();
  const lookup=format==='tvmaze-id';
  const r=await request(url,{redirect:lookup?'manual':'error',signal:AbortSignal.timeout(timeout),
    headers:{accept:format==='rss'?'application/rss+xml, application/xml':format==='html'?'text/html':'application/json',
      'user-agent':'IdealStremio/0.4 (https://github.com/gabrielpgava/ideal-stremio)'}});
  if(lookup&&(r.ok||r.status===301)){
    await r.body?.cancel();
    if(r.status!==301)return;
    return r.headers.get('location')?.match(/^https:\/\/api\.tvmaze\.com\/shows\/([1-9]\d{0,8})$/)?.[1];
  }
  if (!r.ok) {
    if(r.status===429){
      const value=r.headers.get('retry-after');
      const until=/^\d+$/.test(value)?Date.now()+Number(value)*1000:Date.parse(value);
      if(!cooldowns.has(request))cooldowns.set(request,new Map());
      const hosts=cooldowns.get(request);
      hosts.set(url.origin,Math.max(hosts.get(url.origin)??0,Date.now()+60000,Number.isFinite(until)?until:0));
    }
    await r.body?.cancel();
    throw Error('Fonte indisponível');
  }
  const raw=await body(r);
  return format==='json'?JSON.parse(raw):raw;
}

// TVmaze (CC BY-SA) supplies the episode order only. Never follow a supplied URL.
export async function airedEpisodes(request,imdb,task) {
  if(!/^tt\d{5,12}$/.test(imdb))return [];
  const base='https://api.tvmaze.com';
  const id=await get(request,base+'/lookup/shows',{imdb},'tvmaze-id');
  if(!/^[1-9]\d{0,8}$/.test(id))return [];
  const url=base+'/shows/'+id;
  let show;
  try{show=await get(request,url,{embed:'episodes'});}
  catch(err){
    if(!task||!(err instanceof RangeError))throw err;
    show=await get(request,url,{embed:'seasons'});
    if(show.id!==Number(id)||show.externals?.imdb!==imdb)return [];
    task.seasons=show._embedded.seasons.filter(s=>Number.isSafeInteger(s?.id)&&s.id>0&&
      Number.isInteger(s.number)&&s.number>0&&s.number<=999).map(({id,number})=>({id,number})).reverse();
    return [];
  }
  if(show.id!==Number(id)||show.externals?.imdb!==imdb||!Array.isArray(show._embedded?.episodes))return [];
  return released(imdb,show._embedded.episodes);
}

export async function seasonEpisodes(request,imdb,season){
  if(!Number.isSafeInteger(season?.id)||season.id<=0)return [];
  const rows=await get(request,'https://api.tvmaze.com/seasons/'+season.id+'/episodes');
  return released(imdb,rows.filter(ep=>ep?.season===season.number));
}

function released(imdb,episodes){
  const ids=new Set();
  for(const ep of episodes){
    if(ep?.type!=='regular'||!Number.isInteger(ep.season)||ep.season<1||ep.season>999||
       !Number.isInteger(ep.number)||ep.number<1||ep.number>9999||
       typeof ep.airstamp!=='string'||!(Date.parse(ep.airstamp)<=Date.now()))continue;
    ids.add([imdb,ep.season,ep.number].join(':'));
  }
  return [...ids];
}

export async function localized(request,id) {
  if(!/^tt\d{5,12}$/.test(id)) return {aliases:[]};
  const data=await get(request,'https://query.wikidata.org/sparql',{format:'json',
    query:'SELECT DISTINCT ?name ?lang WHERE { ?item wdt:P345 "'+id+'" . '+
      'OPTIONAL { ?item rdfs:label ?name . FILTER(LANG(?name) IN ("pt-br","pt")) } '+
      'OPTIONAL { ?item wdt:P364/wdt:P218 ?lang } } LIMIT 10'});
  const rows=data.results.bindings;
  const aliases=rows.map(x=>x.name).filter(n=>typeof n?.value==='string'&&n.value.length<=185)
    .sort((a,b)=>Number(b['xml:lang']==='pt-br')-Number(a['xml:lang']==='pt-br')).map(n=>n.value);
  const languages=new Set(rows.map(x=>x.lang?.value));
  const [original]=languages;
  return {aliases:[...new Set(aliases)],original:languages.size===1&&/^[a-z]{2}$/.test(original)?original:undefined};
}

// Match the whole movie title and year or a single, unambiguous episode.
export function matches(title,media) {
  const text=words(title);
  if (/\b(?:trailer|sample|bonus|collection|pack|complete|completa|soundtrack|ost|camrip|hdcam|telesync|xxx|temporada)\b/.test(text)) return false;
  return [media.name,...(media.aliases??[])].some(name=>{
    const prefix=words(name);
    if (!prefix || !text.startsWith(prefix+' ')) return false;
    const rest=text.slice(prefix.length+1);
    if (!media.episode) return rest.startsWith(media.year+' ') && !/\bs\d+(?:e\d+)?\b/.test(rest);
    const suffix=rest.replace(new RegExp('^'+media.year+' '),'');
    return suffix.startsWith(media.episode.toLowerCase()+' ') &&
      !/^(?:\d{1,3}\b)|\b(?:e\d+|s\d+e\d+)\b/.test(suffix.slice(media.episode.length).trim());
  });
}

export function checkedStream(s,f) {
  if(!s.infoHash)return [s];
  if(!f||s._registeredSize!=null&&+f.size!==s._registeredSize) return [];
  if(s._checkTitle&&(s._checkTitle.episode?episodeMatch(filename(f),s._checkTitle)!=='episode':
    !matches(filename(f),s._checkTitle)))return [];
  const name=f.short_name??f.name??f.filename;
  const item={...s,_sizeBytes:f.size??s._sizeBytes,behaviorHints:{filename:name}};
  if(s._unverified&&classify(item).kind!=='unknown') {
    if(classify(item).kind==='leg'&&!/legendad|pt[. _-]?br/i.test(name)) return [s];
    delete item._unverified;
  }
  return [item];
}

function candidate(row,media,withTorBox) {
  if (!row || typeof row.title!=='string' || row.title.length>500 || suspicious(row.title) ||
      !/^[a-f0-9]{40}$/i.test(row.hash) || /^0+$/.test(row.hash) ||
      !Number.isSafeInteger(+row.seeds) || +row.seeds<0 ) return [];
  if(row.season!=null&&(row.season!==media.season||row.number!==media.number))return [];
  const id=media.episode?[media.imdb,media.season,media.number].join(':'):media.imdb;
  const indexed=row.files?.length&&episodeFile(row.files,id,{proxy:withTorBox});
  if(row.files?.length&&!indexed)return [];
  // Nome brasileiro restrito a esta edição. O arquivo do TorBox precisa confirmar a identidade.
  if(row.localName)media={...media,aliases:[...(media.aliases??[]),row.localName]};
  let match=media.episode?episodeMatch(row.title,media):matches(row.title,media);
  if(!match&&withTorBox&&media.episode&&indexed&&episodeMatch(filename(indexed),media)==='episode'){
    const range=/\bS(\d{1,3})E(\d{1,4})-E?(\d{1,4})\b/i.exec(row.title);
    if(range&&+range[1]===media.season&&+range[2]<=media.number&&media.number<=+range[3]&&
      episodeMatch(row.title.replace(range[0],media.episode),media)==='episode')match='pack';
  }
  if(!match)return [];
  const item={title:row.title,infoHash:row.hash.toLowerCase(),_sizeBytes:row.size,
    _seeds:Number(row.seeds),behaviorHints:{filename:row.title}};
  if (media.name==='Sintel' && media.year===2010 && !media.episode &&
      (row.studio || /^sintel\s+\(2010\)\s+720p\s+brrip\s+x264\s*-yts$/i.test(row.title))) {
    item.title+=' • Legendado';
    item.subtitles=[sintelPT];
  }
  item._original=media.original;
  item._media=media;
  const info=classify(item);
  if (match==='pack') item._pack=true;
  if(row.verifyName||row.localName) {
    if(match==='pack'&&!row.localName)return [];
    item._checkTitle=media;
  }
  if(row.checkAudio&&info.dual&&info.kind==='unknown') {
    if(/\b(?:hindi|tamil|telugu|ita|latino|rus|german|french|pt[. -]?pt)\b/i.test(row.title))return [];
    item._unverified=true;
  } else if (info.kind==='unknown') {
    if(!(row.neutral&&media.episode&&match!=='pack'||withTorBox&&(row.neutral||row.checkAudio))||info.dual||
       /\b(?:german|french|francais|italian|ita|spanish|espanol|latino|rus|hindi|vostfr|polish|vff|turkish|dubbed|subbed|hin|tel|tam|multi|deutsch)\b/i.test(row.title)) return [];
    item._unverified=true;
  }
  if (info.kind==='leg' && !/\blegendad[oa]s?\b|\bpt[. _-]?br\b|\bleg\b/i.test(item.title)) return [];
  return [item];
}

const knaben=async(request,media,name)=>{
  const data=await get(request,'https://api.knaben.org/v2/search',{q:name+' '+(media.episode??media.year),
    c:media.episode?'2000000':'3000000',o:'seeders',s:'100'});
  return data.hits.filter(x=>x&&!x.unsafe&&!x.xxx).map(x=>({title:x.title,neutral:true,hash:x.hash,seeds:x.seeders,size:x.bytes}));
};
const pirate=async(request,m,term)=>{
  const list=await get(request,'https://apibay.org/q.php',{q:term??m.imdb,cat:200});
  return list.filter(x=>x&&(x.imdb===m.imdb || (term && (!x.imdb||x.imdb==='0')))&&/^2\d\d$/.test(x.category))
    .map(x=>({title:decodeTitle(x.name),neutral:x.imdb===m.imdb,hash:x.info_hash,seeds:x.seeders,size:x.size}));
};
const eztv=async(request,m)=>{
  const data=await get(request,'https://eztvx.to/api/get-torrents',{imdb_id:m.imdb.slice(2),limit:100});
  return (data.torrents??[]).filter(x=>x&&+x.imdb_id===+m.imdb.slice(2))
    .map(x=>({title:x.title,season:+x.season,number:+x.episode,neutral:true,hash:x.hash,seeds:x.seeds,size:x.size_bytes}));
};
const yts=async(request,m)=>{
  const data=await get(request,'https://yts.pw/api/v2/list_movies.json',{query_term:m.imdb});
  if (data.status!=='ok') throw Error('Resultado inválido');
  return (data.data.movies??[]).filter(x=>x?.imdb_code===m.imdb&&+x.year===m.year)
    .flatMap(x=>(x.torrents??[]).map(t=>{
      // A Portuguese or multi-audio label by itself does not establish Brazilian audio.
      const lang=String(t.language??x.language??'');
      const tag=/^(?:pt[-_]?br|brazilian portuguese)$/i.test(lang)?' PT-BR':'';
      return {title:m.name+' '+m.year+' '+t.quality+tag,neutral:true,hash:t.hash,
        seeds:t.seeds,size:t.size_bytes,studio:m.imdb==='tt1727587'};
    }));
};
const nyaa=async(request,m)=>{
  const xml=await get(request,'https://nyaa.si/',{page:'rss',c:'1_0',q:m.name+' '+(m.episode??m.year)},'rss');
  if(!/<rss\b/.test(xml)) throw Error('RSS inválido');
  return xml.split('<item>').slice(1,101).map(item=>({
    title:item.match(/<title>([^<]{1,500})<\/title>/)?.[1]?.replace(/^\[[^\]]+\]\s*/,'').replaceAll('&amp;','&'),
    seeds:item.match(/<nyaa:seeders>(\d+)</)?.[1],hash:item.match(/<nyaa:infoHash>(\w+)</)?.[1]
  }));
};
const releaseTitle=title=>title.replace(/^www\.UIndex\.org\s+-\s+/i,'');
async function bitSearch(request,m,name,suffix='') {
  const q=name.replace(/[:!?]/g,'')+' '+(m.episode??m.year)+suffix;
  const html=await get(request,'https://bitsearch.eu/search',{q},'html');
  return html.split('<div class="torrent-result-card ').slice(1,51).flatMap(card=>{
    const title=card.match(/data-listed-torrent="[^"]+"[^>]*>([^<]{1,500})<\/a>/)?.[1]?.trim();
    const hash=card.match(/href="magnet:\?xt(?:=|&#x3D;)urn:btih:([a-f0-9]{40})(?:&|")/i)?.[1];
    const seeds=card.match(/data-swarm-field="seeders">(\d+)</)?.[1];
    if(!title||suspicious(title)||!hash||!seeds)return [];
    return [{title:releaseTitle(title),hash,seeds,checkAudio:true,verifyName:true}];
  });
}
async function csvSearch(request,m,name) {
  const q=name.replace(/[:!?]/g,'')+' '+(m.episode??m.year);
  const data=await get(request,'https://torrents-csv.com/service/search',{q,type:'torrent',size:50});
  return data.torrents.slice(0,50).map(x=>({title:x.name,hash:x.infohash,seeds:x.seeders,
    size:x.size_bytes,checkAudio:true,verifyName:true}));
}
export async function brazilianIndex(request,imdb) {
  const data=await get(request,'https://torrent-indexer.darklyn.org/search',{q:imdb,limit:100},'json',4200);
  return data.results.slice(0,100);
}
function localTitle(value,m,year) {
  if(typeof value!=='string'||value.length>500||suspicious(value))return;
  const label=value.trim();
  if(m.episode){
    const season=/^(.{1,185}?)\s+(\d{1,3})[ªaº]?\s+temporada\b/i.exec(label);
    if(season&&+season[2]===m.season)return season[1];
  }else{
    const movie=/^(.{1,185}?)(?:\s+torrent)?\s+\((\d{4})\)/i.exec(label);
    if(movie)return +movie[2]===m.year?movie[1]:undefined;
    const short=/^(.{1,185}?)\s+\(brazilian(?:, [a-z]+)*\)$/i.exec(label);
    if(short&&Number(year)===m.year)return short[1];
  }
}
async function brazilian(request,m,name,initial) {
  const rows=name?(await get(request,'https://torrent-indexer.darklyn.org/indexers/torrent-dos-filmes',
    {q:name,imdb:m.imdb,limit:50},'json',1500)).results.slice(0,100):await initial;
  return rows.flatMap(x=>{
    const imdb=typeof x?.imdb==='string'&&x.imdb.match(/^(?:https:\/\/www\.imdb\.com\/(?:pt\/)?title\/)?(tt\d{5,12})\/?$/)?.[1];
    if(imdb!==m.imdb||(!m.episode&&Number(x.year)!==m.year)||
       typeof x.title!=='string'||x.title.length>470||suspicious(x.title)||
       !Array.isArray(x.audio)||!x.audio.includes('Português')) return [];
    if(x.files!=null&&!Array.isArray(x.files))return [];
    let title=releaseTitle(x.title);
    if(!m.episode&&!matches(title,m)){
      const short=m.aliases?.filter(a=>a.includes(':')).map(a=>a.split(':')[0].trim()).find(a=>words(a).split(' ').length>=3&&
        words(title).startsWith(words(a)+' '+m.year+' '));
      if(short)title=m.name+' '+title.slice(title.indexOf(String(m.year)));
    }
    // O índice acrescenta os idiomas ao título. Só as faixas podem confirmar a dublagem.
    if(/\bbrazilian\b/i.test(title)&&
       !/\b(?:subs?|subtitles?|legendas?|legendad[oa]s?|pt[. _-]?pt)\b/i.test(title)) {
      if(x.audio.length>1&&!/\bdual\b/i.test(title))title+=' Dual';
      title+=' Áudio PT-BR';
    }
    const known=m.episode?episodeMatch(title,m):matches(title,m);
    const localName=known?undefined:localTitle(x.original_title,m,x.year);
    return [{title,localName,hash:x.info_hash,seeds:x.seed_count,verifyName:!!name,files:x.files?.map(f=>({
      name:f?.path,size:/^\d+ B$/.test(f?.size)?parseInt(f.size,10):undefined
    }))}];
  });
}
export async function indexes(request,m,withTorBox=false,share=(_,run)=>run(),initial) {
  const bay=term=>share('bay/'+(term??m.imdb),()=>pirate(request,m,term));
  const providers=[['Knaben',()=>knaben(request,m,m.name)],['The Pirate Bay',()=>bay()],
    m.episode?['EZTV',()=>share('eztv',()=>eztv(request,m))]:['YTS',()=>yts(request,m)],['Nyaa',()=>nyaa(request,m)]];
  const br=m.aliases?.find(name=>words(name)!==words(m.name));
  if(m.imdb!=='tt1727587') {
    const pt=(br??m.name).replace(/[:!?]/g,'').trim();
    if(withTorBox) providers.push(['Índice brasileiro',async()=>{
      const rows=await brazilian(request,m,null,initial);
      if(m.episode||rows.some(row=>candidate(row,m,true).length))return rows;
      return brazilian(request,m,pt);
    }]);
    providers.push(['The Pirate Bay BR',()=>bay(pt+' Dublado')]);
    if(m.episode||withTorBox) {
      if(withTorBox) {
        providers.push(['Torrents-CSV',()=>csvSearch(request,m,m.name)],
          ['BitSearch',()=>bitSearch(request,m,m.name)]);
        if(m.episode)providers.push(['Knaben Temporada',()=>share('season/'+m.season,()=>
          knaben(request,{...m,episode:m.episode.split('E')[0]},m.name))],
          ['BitSearch Dual',()=>bitSearch(request,m,m.name,' DUAL')]);
        if(br) providers.push(['Torrents-CSV BR',()=>csvSearch(request,m,br)],
          ['BitSearch BR',()=>bitSearch(request,m,br)]);
      }
      providers.push(['The Pirate Bay PT',()=>bay(pt+' Legendado')]);
      if(br) providers.push(['The Pirate Bay BR',()=>bay(m.name.replace(/:/g,'')+' Dublado')]);
    }
  }
  if(br) providers.unshift(['Knaben BR',()=>knaben(request,m,br)]);
  const results=await Promise.allSettled(providers.map(async ([label,run])=>({
    label,streams:(await run()).slice(0,150).flatMap(row=>candidate(row,m,withTorBox))
  })));
  const ok=results.filter(x=>x.status==='fulfilled').map(x=>x.value);
  if(!ok.length) throw Error('Nenhum índice respondeu');
  return ok;
}

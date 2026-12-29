import {body} from './indexes.mjs';
const seconds=ms=>Math.floor(ms/1000);
const fmt=ms=>[Math.floor(seconds(ms)/60),seconds(ms)%60].map(x=>String(x).padStart(2,'0')).join(':');
export function markers(sources,duration) {
  const result=[];
  for(const key of ['recap','intro']){
    const choices=[];
    for(const [name,data] of Object.entries(sources)) {
      const seg=data?.segments?.[key]??data?.[key];
      if(!seg||seg.match==='out-of-range'||seg.confidence<0.5) continue;
      const start=seg.start_ms??seg.start_sec*1000;
      const end=seg.end_ms??seg.end_sec*1000;
      if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end-start<3000||end-start>360000||
         (duration&&end>duration*1000)) continue;
      choices.push({key,start,end,source:name,match:seg.match??'agnostic'});
    }
    const rank={exact:0,shifted:1,agnostic:2};
    const item=choices.sort((a,b)=>(rank[a.match]??3)-(rank[b.match]??3)||a.end-b.end)[0];
    if(item) result.push(item);
  }
  if(result.length===2&&result[0].end>result[1].start) result[0].end=result[1].start;
  return result.filter(x=>x.end>x.start).sort((a,b)=>a.start-b.start);
}
export function segmentService(request) {
  const cache=new Map();
  return async (id,duration)=>{
    const [imdb,season,episode]=id.split(':');
    if(!/^(tt\d{5,12})$/.test(imdb)||!Number(episode)||!Number(season))return [];
    const key=id+'/'+(duration??'');
    if(cache.get(key)?.until>Date.now()) return cache.get(key).work;
    const fetchOne=async(source,base)=>{
      const u=new URL(base);
      u.search=new URLSearchParams({imdb_id:imdb,season,episode});
      if(source==='SkipDB'&&duration) u.searchParams.set('duration',duration);
      try{
        const r=await request(u,{redirect:'error',signal:AbortSignal.timeout(2100),headers:{accept:'application/json'}});
        if(!r.ok) return [source,null];
        const data=JSON.parse(await body(r,64000));
        if(data.imdb_id!==imdb||+data.season!==+season||+data.episode!==+episode) return [source,null];
        return [source,data];
      } catch {return [source,null];}
    };
    if(cache.size>=128)cache.delete(cache.keys().next().value);
    const work=Promise.all([fetchOne('IntroDB','https://api.introdb.app/segments'),
      fetchOne('SkipDB','https://api.skipdb.tv/api/segments')]).then(arr=>markers(Object.fromEntries(arr),duration));
    cache.set(key,{work,until:Date.now()+3600000});
    return work;
  };
}

export function withChapters(streams,times) {
  if(!times.length) return streams;
  const line=times.map(x=>(x.key==='intro'?'Abertura':'Resumo')+' até '+fmt(x.end)).join(' · ');
  const source=[...new Set(times.map(x=>x.source))].join('/');
  const appended=[],seen=new Set();
  const result=streams.map(s=>{
    const text=s.description+'\n'+line+' · '+source;
    const kind=s.name.split('\n')[0];
    if(s.url&&s.name.endsWith('• TorBox')&&!seen.has(kind)){
      seen.add(kind);
      appended.push({name:'Ideal • Player web\n'+s.name.split('\n')[1],
        title:kind+' · Pular resumo ou abertura',description:kind+' · Pular resumo ou abertura\n'+line+' · '+source,
        externalUrl:s.url.replace('/play/','/watch/')});
    }
    return {...s,title:text,description:text};
  });
  return [...result,...appended];
}

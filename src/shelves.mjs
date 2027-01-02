import {suspicious} from './episodes.mjs';
import {catalogs} from './preferences.mjs';
import {classify,eligible,selectedQuality,selectStreams} from './filter.mjs';
import {checkedStream,get,decodeTitle} from './indexes.mjs';

const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const clean=s=>s.replace(/[._]+/g,' ').replace(/\s+/g,' ').trim();
export function catalogDefinitions(mode,order=['language']) {
  const defs=[];
  if(mode!=='leg') defs.push({type:'movie',id:'ideal-open',name:'Ideal • Filmes dublados'});
  if(mode!=='dub') defs.push({type:'movie',id:'ideal-leg',name:'Ideal • Legendados e áudio original'});
  return order.flatMap(key=>key==='language'?defs:[{
    type:key==='series'?'series':'movie',id:'ideal-'+key,name:'Ideal • '+catalogs[key]
  }]).map(x=>({...x,extra:[{name:'search'},{name:'skip'}]}));
}

function release(row,kind) {
  if(!row||!/^tt[0-9]{5,12}$/.test(row.imdb)||!/^20[17]$/.test(row.category)||
     !/^[a-f0-9]{40}$/i.test(row.info_hash)||!(Number(row.seeders)>0)) return;
  const title=decodeTitle(row.name);
  const match=/^(.{1,140}?)[ ._([\-]+((?:19|20)\d{2})\b/.exec(title);
  if(!match||suspicious(title)||/\b(?:s\d+e\d+|s\d{2}|pack|coleção|trailer|xxx|hdcam|camrip|telesync|pt[- .]?pt)\b/i.test(title)) return;
  const name=clean(match[1]).replace(/[-[( ]+$/,'').trim();
  if(!name||/[<>]/.test(name)) return;
  const stream={title,infoHash:row.info_hash.toLowerCase(),_seeds:Number(row.seeders),
    _sizeBytes:row.size,behaviorHints:{filename:title}};
  const info=classify(stream);
  if(info.kind!==kind || (kind==='leg'&&!/legendad[oa]/i.test(title))) return;
  return {id:row.imdb,name,year:match[2],stream,...info};
}

// Each list is built from tagged releases. Keep the last good list during a short outage.
export function shelves(request,feature,box,discover=discovery(request),read) {
  const store=new Map(),pending=new Map();
  async function load(kind) {
    const prev=store.get(kind);
    if(prev?.until>Date.now()) return prev.rows;
    if(pending.has(kind)) return pending.get(kind);
    const work=(async()=>{
      try {
        const list=await get(request,'https://apibay.org/q.php',{q:kind==='dub'?'Dublado':'Legendado',cat:'201,207'});
        const rows=list.slice(0,100).map(r=>release(r,kind)).filter(Boolean).sort((a,b)=>b.stream._seeds-a.stream._seeds);
        if(!rows.length) throw Error('Catálogo indisponível');
        store.set(kind,{rows,until:Date.now()+1800000,valid:Date.now()+21600000});
        return rows;
      } catch {
        const rows=prev?.valid>Date.now()?prev.rows:[];
        store.set(kind,{rows,until:Date.now()+60000,valid:prev?.valid??0});
        return rows;
      }
    })().finally(()=>pending.delete(kind));
    pending.set(kind,work);
    return work;
  }
  async function indexed(kind,options,series=false){
    if(!box||!read||box.status().state==='off')return [];
    const candidates=[],episodes=new Map();
    const type=series?'series':'movie';
    for(const meta of await discover(series?'series':'top')){
      const id=meta.id+(series?':1:1':'');
      const entry=read(type+'/'+id);
      if(!entry||id===feature.id)continue;
      const streams=entry.batches.flatMap(b=>b.streams).filter(s=>{
        if(options.only==='digital'&&(!/\bweb[ ._-]?(dl|rip)\b/i.test(s.title)||!(s._media?.year>=new Date().getFullYear()-1)))return false;
        const info=classify(s);
        return info.height<=options.ceiling&&(!options.limits||selectedQuality(info.height,options))&&(kind==='todos'||info.kind===kind||info.dual||
          (kind!=='dub'&&s._unverified));
      }).sort((a,b)=>Number(!!a._unverified)-Number(!!b._unverified)||b._seeds-a._seeds);
      for(const [rank,s] of [...new Map(streams.map(s=>[s.infoHash,s])).values()].slice(0,4).entries()){
        candidates.push({meta,id,s,rank});
      }
    }
    const rows=candidates.sort((a,b)=>a.rank-b.rank||b.s._seeds-a.s._seeds).slice(0,96);
    if(!rows.length)return [];
    for(const {s,id} of rows)episodes.set(s.infoHash,id);
    const files=await box.catalogFiles(type+kind,[...episodes.keys()],episodes);
    const metas=new Map();
    for(const {meta,id,s} of rows){
      const file=files.get(s.infoHash);
      if(!file||metas.has(meta.id))continue;
      const batches=box.annotate([{label:'Ideal',streams:checkedStream(s,file)}],id);
      const [card]=selectStreams(batches,{...options,mode:kind,episodes:series,
        cached:new Set([s.infoHash]),playback:()=> 'preview'});
      if(!card?.url)continue;
      const label=card.name.replace('Ideal • ','').replace('\n',' • ');
      metas.set(meta.id,{...meta,description:[series?'T1 E1':'',label,card.description].filter(Boolean).join(' · ')});
    }
    return [...metas.values()];
  }
  return {
    async list(kind,options) {
      const {search='',skip=0,origin,catalog,mode}=options;
      const page=rows=>rows.filter(m=>norm(m.name).includes(norm(search))||m.id===search).slice(skip,skip+100);
      if(catalog&&!['open','leg'].includes(catalog)){
        if(catalog==='series'&&box&&read){
          const [ready,all]=await Promise.all([indexed(mode,options,true),discover('series')]);
          const ids=new Set(ready.map(m=>m.id));
          return page([...ready,...all.filter(m=>!ids.has(m.id))]);
        }
        if(!['ready','digital'].includes(catalog))return page(await discover(catalog));
        if(catalog==='ready'&&!box)return [];
        const kinds=mode==='todos'?['dub','leg']:[mode];
        const rows=await Promise.all(kinds.map(k=>this.list(k,{...options,search:'',skip:0,catalog:null,only:catalog})));
        return page([...new Map(rows.flat().map(m=>[m.id,m])).values()]);
      }
      const [rows,available]=await Promise.all([load(kind),indexed(kind,options)]);
      const files=box&&rows.length&&await box.catalogFiles(kind,rows.map(r=>r.stream.infoHash));
      const metas=new Map(available.map(m=>[m.id,m]));
      for(const r of rows) {
        if(metas.has(r.id)||r.id===feature.id) continue;
        if(options.only==='digital'&&(!/\bweb[ ._-]?(dl|rip)\b/i.test(r.stream.title)||+r.year<new Date().getFullYear()-1))continue;
        let info=r,source=r.stream;
        if(box) {
          const file=files.get(r.stream.infoHash);
          if(!file)continue;
          const stream={...r.stream,_sizeBytes:file.size??r.stream._sizeBytes,behaviorHints:{filename:file.short_name??file.name??file.filename}};
          const [batch]=box.annotate([{streams:[stream]}],r.id);
          source=batch.streams[0];
          info=classify(source,kind);
          if(info.kind!==kind)continue;
        }
        if(!eligible(info,source,options)||(!selectedQuality(info.height,options)&&
           !(options.fallback&&info.height>0&&info.height<options.preferred)))continue;
        const tag=(kind==='dub'?'Dublado':'Legendado')+(source._verified===kind?'':' (provável)');
        const meta={type:'movie',id:r.id,name:r.name,releaseInfo:r.year,
          poster:'https://images.metahub.space/poster/medium/'+r.id+'/img',
          background:'https://images.metahub.space/background/medium/'+r.id+'/img',
          description:[r.name+' ('+r.year+')',tag,info.height?info.height+'p':'',info.dual?'Dual-audio':''].filter(Boolean).join(' • ')};
        metas.set(r.id,meta);
      }
      if(!options.only)metas.set(feature.id,{...feature,background:origin+'/cinema.jpg'});
      return page([...metas.values()]);
    },
    streams(id){
      const rows=[...store.values()].flatMap(x=>x.valid>Date.now()?x.rows:[]);
      return rows.filter(x=>x.id===id).map(x=>x.stream);
    }
  };
}

// As listas editoriais usam metadados públicos. A disponibilidade é calculada por instalação.
export function discovery(request){
  const cache=new Map();
  async function load(type){
    if(type==='br'){
      const query=`SELECT ?imdb ?filmLabel ?year WHERE {
        {SELECT ?film ?imdb (YEAR(MIN(?date)) AS ?year) WHERE {
          ?film wdt:P495 wd:Q155; wdt:P31 wd:Q11424; wdt:P345 ?imdb; wdt:P577 ?date.
          FILTER(?date <= NOW())
        } GROUP BY ?film ?imdb ORDER BY DESC(?year) LIMIT 100}
        SERVICE wikibase:label { bd:serviceParam wikibase:language "pt,en". }
      }`;
      const data=await get(request,'https://query.wikidata.org/sparql',{format:'json',query},'json',6000);
      return data.results.bindings.map(row=>({type:'movie',id:row.imdb?.value,name:row.filmLabel?.value,releaseInfo:row.year?.value}));
    }
    const rows=[];
    for(let page=0;page<3;page++){
      const extra=page?'/skip='+rows.length:'';
      const data=await get(request,'https://cinemeta-catalogs.strem.io/top/catalog/'+type+'/top'+extra+'.json')
        .catch(error=>{if(!rows.length)throw error;});
      if(!data?.metas?.length)break;
      rows.push(...data.metas);
      if(!data.hasMore)break;
    }
    return rows;
  }
  return async key=>{
    const type=['series','br'].includes(key)?key:'movie';
    const last=cache.get(type);
    if(!last||last.until<Date.now()){
      const entry={until:Date.now()+1800000};
      entry.work=load(type).then(rows=>{
        const valid=rows.filter(m=>/^tt\d{5,12}$/.test(m?.id)&&typeof m.name==='string'&&
          m.type===(type==='series'?'series':'movie')&&(!m.released||Date.parse(m.released)<=Date.now()));
        if(!valid.length)throw Error('Catálogo vazio');
        return [...new Map(valid.map(m=>[m.id,m])).values()];
      }).catch(()=>{entry.until=Date.now()+60000;return last?.work??[];});
      cache.set(type,entry);
    }
    const rows=await cache.get(type).work;
    const date=m=>Date.parse(m.released);
    let list=rows;
    if(key==='now'||key==='family'){
      const hour=Number(new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',hourCycle:'h23'}).format());
      const periods=[/Horror|Thriller/,/Family|Animation/,/Adventure|Action/,/Drama|Comedy/];
      const genre=periods[key==='family'?1:Math.floor(hour/6)];
      list=rows.filter(m=>Array.isArray(m.genres)&&m.genres.some(g=>genre.test(g)));
    }
    if(key==='best')list=rows.filter(m=>+m.imdbRating>=8).sort((a,b)=>b.imdbRating-a.imdbRating);
    if(key==='new')list=rows.filter(m=>date(m)>Date.now()-180*86400000).sort((a,b)=>date(b)-date(a));
    return list.map(({id,type,name,releaseInfo,description})=>({id,type,name,releaseInfo,description,
      poster:'https://images.metahub.space/poster/medium/'+id+'/img',
      background:'https://images.metahub.space/background/medium/'+id+'/img'}));
  };
}

import {suspicious} from './episodes.mjs';
import {classify} from './filter.mjs';
import {get,decodeTitle} from './indexes.mjs';

const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const clean=s=>s.replace(/[._]+/g,' ').replace(/\s+/g,' ').trim();
export function catalogDefinitions(mode) {
  const defs=[];
  if(mode!=='leg') defs.push({type:'movie',id:'ideal-open',name:'Ideal • Filmes dublados'});
  if(mode!=='dub') defs.push({type:'movie',id:'ideal-leg',name:'Ideal • Filmes legendados'});
  return defs.map(x=>({...x,extra:[{name:'search'},{name:'skip'}]}));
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
export function shelves(request,feature,box) {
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
  return {
    async list(kind,{allowDual,ceiling,search='',skip=0,origin}) {
      const rows=await load(kind);
      const files=box&&await box.catalogFiles(kind,rows.map(r=>r.stream.infoHash));
      const metas=new Map();
      for(const r of rows) {
        if(metas.has(r.id)||r.id===feature.id) continue;
        let info=r;
        if(box) {
          const file=files.get(r.stream.infoHash);
          if(!file)continue;
          const stream={...r.stream,behaviorHints:{filename:file.short_name??file.name??file.filename}};
          const [batch]=box.annotate([{streams:[stream]}],r.id);
          info=classify(batch.streams[0],kind);
          if(info.kind!==kind)continue;
        }
        if(info.height>ceiling||(!allowDual&&info.dual))continue;
        const tag=kind==='dub'?'Dublado':'Legendado';
        const meta={type:'movie',id:r.id,name:r.name,releaseInfo:r.year,
          poster:'https://images.metahub.space/poster/medium/'+r.id+'/img',
          background:'https://images.metahub.space/background/medium/'+r.id+'/img',
          description:[r.name+' ('+r.year+')',tag,info.height?info.height+'p':'',info.dual?'Áudio duplo':''].filter(Boolean).join(' • ')};
        metas.set(r.id,meta);
      }
      metas.set(feature.id,{...feature,background:origin+'/cinema.jpg'});
      return [...metas.values()].filter(m=>norm(m.name).includes(norm(search))||m.id===search).slice(skip,skip+100);
    },
    streams(id){
      const rows=[...store.values()].flatMap(x=>x.valid>Date.now()?x.rows:[]);
      return rows.filter(x=>x.id===id).map(x=>x.stream);
    }
  };
}

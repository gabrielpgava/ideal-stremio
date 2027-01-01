import {probeTracks,trackStore,validResponse} from './audio.mjs';
import {libraryIndex} from './library.mjs';
import {audioQuota} from './audio-quota.mjs';
import {randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {body} from './indexes.mjs';

const minute=60000;
const miss=Symbol('item');
const idOK=n=>Number.isSafeInteger(n)&&n>=0;
const validKey=s=>typeof s==='string'&&/^[\w.~-]{16,256}$/.test(s);
const emptyHash='0'.repeat(40);

// https://support.torbox.app/en/articles/13181686-accessing-torbox-with-nextdns
export function mediaHost(url) {
  return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
    url.hostname!=='api.torbox.app'&&
    (/(^|\.)(torbox\.app|torboxcdn\.com|torboxcdn\.net)$/.test(url.hostname)||
     /\.tb-cdn\.(cx|io|pw|sh|st|to|earth)$/.test(url.hostname));
}

import {episodeFile,filename} from './episodes.mjs';
function video(files,id,strict) {
  const file=episodeFile(files,id,{proxy:true});
  if(!file||!idOK(file.id)) throw miss;
  return file;
}
function sameFile(file,expected) {
  return filename(file)===filename(expected)&&
    (expected.size==null||+expected.size===+file.size)&&
    (expected.id==null||expected.id===file.id);
}

// The only state shared across requests is private to this installation.
// An old request cannot reactivate a replaced or suspended account.
export function torBox({request=fetch,directory,clock=Date.now}={}) {
  const path=directory&&join(directory,'torbox.local.json');
  const tracks=trackStore(directory);
  const library=libraryIndex(directory,clock);
  const quota=audioQuota(directory,clock);
  const tickets=new Map(), pending=new Map(),blocked=new Map();
  const isBlocked=(hash,id)=>blocked.get(hash+'/'+id)>clock();
  let state,probe,revision=0;
  if(path) {
    try {
      const saved=JSON.parse(readFileSync(path,'utf8'));
      if(validKey(saved.key)) state=saved;
    } catch(e) {if(e.code!=='ENOENT') throw e;}
  }
  let verifiedUntil=0;
  function persist(value) {
    if(!path) return;
    if(!value) return rmSync(path,{force:true});
    const tmp=path+'.'+randomBytes(6).toString('hex');
    writeFileSync(tmp,JSON.stringify(value),{mode:0o600,flag:'wx'});
    renameSync(tmp,path);
  }
  function status(){
    if(!state) return {state:'off'};
    return {state:state.reason?'paused':verifiedUntil>clock()?'ready':'pending',
      reason:state.reason, retryAt:state.retryAt};
  }
  function pause(reason,delay,after=0) {
    revision++;
    tickets.clear();
    verifiedUntil=0;
    state={key:state.key,reason,retryAt:Math.max(clock()+delay,after),after};
    try {persist(state);} catch { /* Stay suspended in memory even on a full disk. */ }
  }
  function guard(rev) { if(!state||rev!==revision) throw miss; }
  async function api(rev,route,params={},form) {
    guard(rev);
    const url=new URL('https://api.torbox.app/v1/api/'+route);
    const headers={accept:'application/json'};
    if(route==='torrents/requestdl') params.token=state.key;
    else headers.authorization='Bearer '+state.key;
    url.search=new URLSearchParams(params).toString();
    let r,payload;
    try {
      r=await request(url,{headers,method:form?'POST':'GET',body:form,redirect:'error',
        signal:AbortSignal.timeout(form?7000:3200)});
      payload=JSON.parse(await body(r,2500000));
    } catch { /* handle network errors and non-JSON status responses alike */ }
    guard(rev);
    if(r?.ok && payload?.success===true && !payload.error) return payload.data;
    const code=String(payload?.error??'');
    const status=r?.status;
    const header=r?.headers.get('retry-after');
    const until=header?(/^\d+$/.test(header)?clock()+Number(header)*1000:Date.parse(header)):0;
    const after=Number.isFinite(until)?until:0;
    if(status===401||/TOKEN|UNAUTHORIZED/.test(code)) pause('key',30*minute,after);
    else if(status===429||/LIMIT|QUOTA|BANDWIDTH/.test(code)) {
      pause('limit',10*minute,after);
    } else if([402,403].includes(status)||/PLAN|SUBSCRIPTION|UPGRADE|PREMIUM|EXPIRED/.test(code)) pause('plan',30*minute,after);
    else if(code==='DUPLICATE_ITEM' && route==='torrents/createtorrent') return {duplicate:true};
    else if(!['DOWNLOAD_NOT_CACHED','ITEM_NOT_FOUND','DOWNLOAD_TOO_LARGE','INVALID_MAGNET'].includes(code))
      pause('api',2*minute,after);
    throw miss;
  }
  async function query(rev,hashes,withFiles=false) {
    const data=await api(rev,'torrents/checkcached',{hash:hashes.join(','),format:'list',list_files:String(withFiles)});
    guard(rev);
    if(!data||typeof data!=='object') {pause('api',2*minute);throw miss;}
    if(withFiles) {
      const items=Array.isArray(data)?data:Object.entries(data).map(([hash,x])=>({...x,hash}));
      return items.filter(x=>x?.hash&&hashes.includes(x.hash.toLowerCase()));
    }
    const found=Array.isArray(data)?data.map(x=>typeof x==='string'?x:x?.hash):Object.keys(data).filter(h=>data[h]);
    return new Set(found.map(h=>String(h).toLowerCase()).filter(h=>hashes.includes(h)));
  }
  async function verify(force=false) {
    if(!state) return false;
    if(probe) return probe;
    if(state.after>clock() || (!force&&state.retryAt>clock())) return false;
    if(!force && verifiedUntil>clock()) return true;
    const rev=revision;
    probe=(async()=>{
      try {
        const user=await api(rev,'user/me');
        guard(rev);
        const expiry=user?.premium_expires_at;
        const end=expiry?Date.parse(expiry):Infinity;
        if(![1,2,3].includes(Number(user?.plan)) || !(end>clock()) || user?.is_banned) {
          pause('plan',30*minute); return false;
        }
        // An expired cooldown never restores service by itself. Check both APIs first.
        await query(rev,[emptyHash]);
        guard(rev);
        if(state.reason) {
          persist({key:state.key});
          state={key:state.key};
        }
        verifiedUntil=Math.min(clock()+5*minute,end);
        return true;
      } catch {return false;}
    })();
    const active=probe;
    try {return await active;} finally {if(probe===active) probe=null;}
  }
  async function configure(action,key) {
    if(action==='save'||action==='remove') {
      if(action==='save'&&!validKey(key)) throw Error('Chave inválida');
      const next=action==='save'?{key}:undefined;
      if(!state || state.key!==next?.key) {
        library.clear();
        persist(next);
        revision++; probe=null; state=next; verifiedUntil=0; tickets.clear(); pending.clear();
      }
    } else if(action!=='check') throw Error('Ação inválida');
    if(state) await verify(true);
    return status();
  }
  async function sharedQuery(ids,withFiles) {
    const rev=revision;
    const k=rev+':'+withFiles+':'+ids.join(',');
    // Uma ficha pode chegar enquanto as quatro fileiras da Home estão carregando.
    while(!pending.has(k)&&pending.size>=4){
      await Promise.race(pending.values()).catch(()=>{});
      guard(rev);
      if(verifiedUntil<=clock())throw miss;
    }
    if(!pending.has(k)) {
      pending.set(k,query(rev,ids,withFiles).finally(()=>pending.delete(k)));
    }
    const result=await pending.get(k);
    guard(rev);
    return result;
  }
  async function cached(hashes) {
    const ids=[...new Set(hashes)].filter(h=>/^[0-9a-f]{40}$/.test(h)).sort().slice(0,80);
    if(!ids.length||!await verify()) return new Set();
    const result=await sharedQuery(ids,false).catch(()=>new Set());
    return verifiedUntil>clock()?result:new Set();
  }
  async function inspectBatches(ids,id='',report) {
    const found=new Map();
    const rev=revision;
    if(!ids.length||!await verify()) return found;
    try {
      // Duas consultas por ficha. As fileiras da Home continuam em série.
      const step=typeof id==='string'&&id?48:24;
      for(let i=0;i<ids.length;i+=step){
        guard(rev);
        if(verifiedUntil<=clock())return new Map();
        const jobs=[sharedQuery(ids.slice(i,i+24),true)];
        if(step===48&&i+24<ids.length)jobs.push(sharedQuery(ids.slice(i+24,i+48),true));
        const groups=await Promise.all(jobs);
        for(const item of groups.flat()){
          report?.cached.add(item.hash.toLowerCase());
          const hash=item.hash.toLowerCase(),mediaId=id instanceof Map?id.get(hash):id;
          const file=episodeFile(item.files,mediaId,{proxy:true});
          if(file&&!isBlocked(hash,mediaId))found.set(hash,file);
        }
      }
      guard(rev);
    } catch {return new Map();}
    if(verifiedUntil<=clock())return new Map();
    if(report)report.complete=true;
    return found;
  }
  function inspect(hashes,id,report) {
    const ids=[...new Set(hashes)].filter(h=>/^[0-9a-f]{40}$/.test(h)&&h!==emptyHash);
    return inspectBatches(ids.slice(0,96),id,report);
  }
  async function registrations(rev,force=false){
    guard(rev);
    const rows=await library.list(state.key,rev,params=>api(rev,'torrents/mylist',params),()=>{
      guard(rev);
      if(verifiedUntil<=clock())throw miss;
    },force);
    guard(rev);
    return rows;
  }
  async function registeredMedia(id) {
    if(!tracks.hasReports()||!await verify())return [];
    const rev=revision;
    const rows=await registrations(rev).catch(()=>null);
    if(!rows||rev!==revision||verifiedUntil<=clock())return [];
    const result=[];
    for(const [infoHash,item] of rows){
      if(!item.download_finished)continue;
      const report=tracks.read(infoHash,id);
      if(report?.video&&Number.isSafeInteger(report.total)&&report.total>0)
        result.push({infoHash,_registeredSize:report.total});
    }
    return result;
  }
  const catalogCache=new Map();
  async function catalogFiles(kind,hashes,episodes) {
    const ids=[...new Set(hashes)].slice(0,100);
    const rev=revision,signature=ids.map(h=>h+(episodes?.get(h)??'')).join(',');
    const saved=catalogCache.get(kind);
    if(saved?.rev===rev&&saved.signature===signature&&saved.until>clock()&&verifiedUntil>clock())
      return saved.files;
    const files=await inspectBatches(ids,episodes);
    if(revision!==rev||verifiedUntil<=clock())return new Map();
    catalogCache.set(kind,{rev,signature,files,until:clock()+2*minute});
    return files;
  }
  function ticket(hash,id,origin,strict=false,expected,registeredOnly=false) {
    const ref=randomBytes(24).toString('hex');
    if(tickets.size>=1024) tickets.delete(tickets.keys().next().value);
    tickets.set(ref,{hash,id,strict,expected,registeredOnly,until:clock()+2*60*minute});
    return origin+'/play/'+ref;
  }
  async function resolve(entry,rev,registered) {
    const {hash,id}=entry;
    let add;
    if(!registered&&!entry.registeredOnly){
      const form=new FormData();
      for(const [k,v] of Object.entries({magnet:'magnet:?xt=urn:btih:'+hash,
        add_only_if_cached:'true',seed:'3',allow_zip:'false',details:'true'})) form.set(k,v);
      entry.stage='cadastro';
      add=await api(rev,'torrents/createtorrent',{},form);
    }
    entry.stage='arquivo';
    let torrent=registered??add?.details;
    if(add?.duplicate||entry.registeredOnly){
      torrent=(await registrations(rev,!!add?.duplicate)).get(hash);
      if(!torrent?.download_finished)throw miss;
    }
    if(torrent&&!torrent.files&&idOK(torrent.id)){
      const item=await api(rev,'torrents/mylist',{id:torrent.id,bypass_cache:true,files:true});
      if(item?.id!==torrent.id||!item.download_finished||!item.files)throw miss;
      torrent=item;
    }
    const tid=add?.torrent_id??torrent?.id;
    if(!idOK(tid)||!tid) throw miss;
    if(!torrent?.files) torrent=await api(rev,'torrents/myitem',{id:tid,bypass_cache:true,files:true});
    if(!torrent||torrent.hash?.toLowerCase()!==hash||torrent.download_finished===false||
       (torrent.id!=null&&torrent.id!==tid)) throw miss;
    const file=video(torrent.files,id,entry.strict);
    const expected=entry.expected;
    if(expected&&!sameFile(file,expected))throw miss;
    entry.expected=file;
    entry.ext=filename(file).split('.').pop().toLowerCase();
    entry.stage='link';
    const target=await api(rev,'torrents/requestdl',{torrent_id:tid,file_id:file.id,redirect:false});
    guard(rev);
    entry.stage='cdn';
    const cdn=new URL(target);
    if(!mediaHost(cdn))throw miss;
    entry.stage='metadados';
    const report=await probeTracks(request,cdn.href);
    guard(rev);
    if(!report.video||(file.size!=null&&+file.size!==report.total)||(['mkv','webm'].includes(entry.ext)&&report.format!=='MKV')||
       (['mp4','m4v'].includes(entry.ext)&&report.format!=='MP4')) throw Error('invalid video');
    entry.report=report;
    tracks.store(hash,id,report);
    if(torrent.download_finished===true)library.remember(hash,tid);
    return cdn.href;
  }
  function blockInvalid(entry,error){
    if(error?.message==='invalid video'||entry.stage==='arquivo') {
      if(blocked.size>=1024) blocked.delete(blocked.keys().next().value);
      // Uma falha temporária em um episódio não invalida a temporada inteira.
      blocked.set(entry.hash+'/'+entry.id,clock()+2*minute);
      catalogCache.clear();
    }
  }
  async function analyze(entry,rev,registered) {
    const {id,hash,expected}=entry;
    if(registered&&(!registered.download_finished||!idOK(registered.id)))return {stage:'arquivo'};
    // A queued lookup may have outlived its initial cache response.
    const file=(await inspect([hash],id)).get(hash);
    guard(rev);
    if(!file||!expected||!sameFile(file,expected)||verifiedUntil<=clock())return {stage:'arquivo'};
    if(!quota.enabled()||(!registered&&!quota.reserve(id,hash)))return {stage:'limite'};
    entry.expected=file;
    try{
      await resolve(entry,rev,registered);
      return entry.report;
    }catch(e){
      if(rev===revision)blockInvalid(entry,e);
      return {stage:entry.stage??'conta'};
    }
  }
  const checking=new Map(),recent=new Map();
  let tail=Promise.resolve();
  function automatic(id,candidates){
    if(checking.has(id))return checking.get(id);
    if(!candidates.length||checking.size>=3||status().state!=='ready'||!quota.enabled()||
       recent.get(id)>clock()||!/^tt\d{5,12}(?::(?:0|[1-9]\d{0,3}):[1-9]\d{0,4})?$/.test(id))return;
    const rev=revision;
    const work=tail.then(async()=>{
      guard(rev);
      if(!quota.enabled()||!await verify())return;
      guard(rev);
      const wanted=candidates.filter(x=>!tracks.read(x.hash,id)&&!isBlocked(x.hash,id));
      if(!wanted.length)return;
      if(recent.size>=96)recent.delete(recent.keys().next().value);
      recent.set(id,clock()+2*minute);
      const byHash=await registrations(rev);
      wanted.sort((a,b)=>Number(byHash.has(b.hash))-Number(byHash.has(a.hash)));
      let count=0;
      for(const {hash,expected,allowNew} of wanted){
        guard(rev);
        if(count>=4||verifiedUntil<=clock()||!quota.enabled())break;
        if(tracks.read(hash,id)||isBlocked(hash,id))continue;
        const registered=byHash.get(hash);
        if(!registered&&(!allowNew||!quota.reserve(id,hash,false)))continue;
        count++;
        await analyze({hash,id,expected},rev,registered);
      }
    }).catch(()=>{}).finally(()=>checking.delete(id));
    checking.set(id,work);
    tail=work;
    return work;
  }
  async function play(ref) {
    const entry=tickets.get(ref);
    if(!entry||entry.until<=clock()||isBlocked(entry.hash,entry.id)||!await verify()||tickets.get(ref)!==entry) return null;
    if(entry.fresh>clock()) return entry.url;
    if(!entry.work) entry.work=resolve(entry,revision).then(url=>{
      entry.fresh=clock()+5*minute; entry.url=url; return url;
    }).catch(e=>{
      blockInvalid(entry,e);
      return null;
    }).finally(()=>{delete entry.work;});
    return entry.work;
  }
  function episode(ref) {
    const entry=tickets.get(ref);
    return entry?.until>clock()?entry.id:null;
  }
  async function scan(ref) {
    const entry=tickets.get(ref);
    if(!entry||!episode(ref)) return {stage:'expirado'};
    const existing=tracks.read(entry.hash,entry.id);
    if(existing?.video) return {...existing,saved:true};
    if(quota.configured()){
      if(!quota.enabled()||!await verify())return {stage:'conta'};
      const rev=revision;
      try{
        const registered=(await registrations(rev)).get(entry.hash);
        return await analyze(entry,rev,registered);
      }catch{return {stage:'conta'};}
    }
    const target=await play(ref);
    if(!target) return {stage:entry.stage??'conta'};
    return entry.report;
  }

  // TorBox links may contain the user's key. Only send media bytes to the player.
  async function media(ref,range,method,signal) {
    if(range&&!/^bytes=(?:[0-9]{1,15}-[0-9]{0,15}|-[0-9]{1,15})$/.test(range))return null;
    const target=await play(ref),entry=tickets.get(ref);
    if(!target||!entry?.report?.video||isBlocked(entry.hash,entry.id))return null;
    const {format,total}=entry.report;
    const headers={'Content-Type':format==='MKV'?'video/x-matroska':'video/mp4',
      'Content-Disposition':'inline; filename="ideal.'+(format==='MKV'?'mkv':'mp4')+'"',
      'Accept-Ranges':'bytes','Content-Length':String(total)};
    if(method==='HEAD')return {status:200,headers};
    const [first,last]=(range??'bytes=0-').slice(6).split('-');
    const start=first===''?Math.max(0,total-Number(last)):Number(first);
    const end=first===''||!last?total-1:Math.min(total-1,Number(last));
    if(start>end||signal?.aborted)return null;
    const r=await request(target,{redirect:'error',signal,headers:{range:'bytes='+start+'-'+end,'accept-encoding':'identity'}});
    const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers.get('content-range'));
    if(r.status!==206||!match||+match[3]!==total||+match[1]!==start||+match[2]!==end||
       (r.headers.has('content-length')&&Number(r.headers.get('content-length'))!==end-start+1)||
       !validResponse(r)||!r.body||tickets.get(ref)!==entry||entry.until<=clock()) {
      await r.body?.cancel();return null;
    }
    headers['Content-Length']=String(+match[2]-+match[1]+1);
    if(range) headers['Content-Range']=match[0];
    let left=end-start+1;
    const body=r.body.pipeThrough(new TransformStream({
      transform(chunk,controller){
        if((left-=chunk.byteLength)<0)throw Error('range');
        controller.enqueue(chunk);
      },
      flush(){if(left)throw Error('range');}
    }));
    const firstRequest=!entry.served;
    entry.served=true;
    return {status:range?206:200,headers,body,firstRequest};
  }
  return {revoke:()=>tickets.clear(),configure,status,cached,inspect,registeredMedia,catalogFiles,ticket,play,episode,scan,media,automatic,annotate:tracks.annotate};
}

import {readFileSync,renameSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

const cap=256*1024;
const code=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[._ -]+/g,'-');
export function lang(tag,name='') {
  const c=code(tag),n=code(name);
  if(/^(?:pt|por)-br$/.test(c)) return 'pt-BR';
  if(/^(?:pt|por)-pt$/.test(c)) return 'pt-PT';
  if(/^(?:pt|por|und|unknown)?$/.test(c)) {
    if(/\b(?:pt-?br|portuguese?-?(?:br|brasil|brazil|brasileiro)|brazilian-portuguese|brasil|brazilian)\b/.test(n)) return 'pt-BR';
    if(/\b(?:pt-pt|portugal|european-portuguese)\b/.test(n)) return 'pt-PT';
    if(c==='por'||c==='pt'||/\bportuguese?\b/.test(n)) return 'pt';
  }
  return ({eng:'en',spa:'es',fra:'fr',fre:'fr',ger:'de',deu:'de',ita:'it',jpn:'ja',rus:'ru'})[c]||
    (/^[a-z]{2,3}(-[a-z]{2,4})?$/.test(c)?c:'und');
}
function vint(b,p,tag=false) {
  if(!b[p]) return;
  let n=1,mask=128;
  while(!(b[p]&mask)){n++; mask>>=1;}
  if(n>(tag?4:8)||p+n>b.length) return;
  let v=tag?b[p]:b[p]&(mask-1);
  for(let i=1;i<n;i++) v=v*256+b[p+i];
  return [v,p+n];
}
function* ebml(b,start=0,end=b.length){
  for(let i=0;i<4096&&start<end;i++){
    const t=vint(b,start,true),len=t&&vint(b,t[1]);
    if(!len||len[1]>end) return;
    const next=len[1]+len[0];
    yield [t[0],len[1],Math.min(next,end),next<=end];
    start=next;
  }
}
function mkv(b) {
  const result={format:'MKV',video:false,audio:[],subtitles:[]};
  for(const [root,a,z] of ebml(b)) if(root===0x18538067)
    for(const [tag,j,k,complete] of ebml(b,a,z)) if(tag===0x1654ae6b&&complete){
      for(const [entry,s,e] of ebml(b,j,k)) if(entry===0xae){
        let type,language,ietf,name,codec,video;
        for(const [key,p,q] of ebml(b,s,e)) {
          if(key===0x83) type=b[p];
          if(key===0x86) codec=b.toString('utf8',p,q);
          if(key===0xe0&&q>p) video=true;
          if(key===0x22b59c) language=b.toString('utf8',p,q);
          if(key===0x22b59d) ietf=b.toString('utf8',p,q);
          if(key===0x536e) name=b.toString('utf8',p,q);
        }
        if(type===1&&video&&codec?.startsWith('V_'))result.video=true;
        if(type===2||type===17) result[type===2?'audio':'subtitles'].push(lang(ietf||language,name));
      }
      return result;
    }
  return result;
}
function* atoms(b,start=0,end=b.length) {
  for(let i=0;i<4096&&start+8<=end;i++){
    let n=b.readUInt32BE(start),skip=8;
    if(n===1){if(start+16>end) return;n=Number(b.readBigUInt64BE(start+8));skip=16;}
    if(!Number.isSafeInteger(n)||n<skip) return;
    yield [b.toString('ascii',start+4,start+8),start+skip,start+n];
    start+=n;
  }
}
function mp4(b) {
  const result={format:'MP4',video:false,audio:[],subtitles:[]};
  for(const [tag,a,z] of atoms(b)) {
    if(tag!=='moov'||z>b.length) continue;
    for(const [t,j,k] of atoms(b,a,z)) if(t==='trak')
      for(const [m,s,e] of atoms(b,j,k)) if(m==='mdia') {
        let kind,language;
        for(const [key,p,q] of atoms(b,s,e)) {
          if(key==='hdlr'&&q>=p+12) kind=b.toString('ascii',p+8,p+12);
          if(key==='elng') language=b.toString('utf8',p+4,q).replace(/\0/g,'');
          if(key==='mdhd'&&!language) {
            const off=p+(b[p]===1?32:20);
            if(off+2<=q) {
              const num=b.readUInt16BE(off);
              language=String.fromCharCode(...[10,5,0].map(n=>96+((num>>n)&31)));
            }
          }
        }
        if(kind==='vide') result.video=true;
        if(kind==='soun')result.audio.push(lang(language));
        if(['text','subt','sbtl','clcp'].includes(kind))result.subtitles.push(lang(language));
      }
  }
  return result;
}

export async function probeTracks(request,url) {
  let bytes=0,total;
  async function range(start) {
    const end=Math.min(start+cap-1,(total??Infinity)-1);
    const r=await request(url,{redirect:'error',headers:{Range:'bytes='+start+'-'+end,'Accept-Encoding':'identity'},
      signal:AbortSignal.timeout(9000)});
    const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers.get('content-range'));
    if(r.status!==206||!match||+match[1]!==start||+match[2]>end||+match[3]<=cap*2||
       (total&&total!==+match[3])||Number(r.headers.get('content-length'))>cap){
      await r.body?.cancel();throw Error('range');
    }
    total=+match[3];
    const parts=[];
    let received=0;
    for await(const data of r.body){
      bytes+=data.length;
      if(bytes>cap*2||(received+=data.length)>cap) throw Error('range');
      parts.push(data);
    }
    if(received!==Number(match[2])-start+1)throw Error('range');
    return Buffer.concat(parts);
  }
  const b=await range(0);
  let result;
  if(b.length>=4&&b.readUInt32BE(0)===0x1a45dfa3) result=mkv(b);
  else if(b.toString('ascii',4,8)==='ftyp'){
    result=mp4(b);
    if(!result.audio.length) {
      const offset=[...atoms(b)].find(([tag])=>tag==='mdat')?.[2];
      if(offset>=cap&&offset<total) result=mp4(await range(offset));
    }
  }
  if(!result?.video) throw Error('invalid video');
  return {...result,total,bytes};
}

export function trackStore(directory) {
  const path=directory&&join(directory,'tracks.local.json');
  const key=(hash,id)=>createHash('sha256').update(hash+'/'+id).digest('hex');
  let map=new Map();
  if(path) try {map=new Map(JSON.parse(readFileSync(path,'utf8')));} catch {}
  function store(hash,id,report) {
    if(!report.audio.length) return;
    map.set(key(hash,id),report);
    while(map.size>500) map.delete(map.keys().next().value);
    if(path){
      writeFileSync(path+'.tmp',JSON.stringify([...map]),{mode:0o600});
      renameSync(path+'.tmp',path);
    }
  }
  function annotate(batches,id){
    return batches.map(b=>({...b,streams:b.streams.map(s=>{
      const report=s.infoHash&&map.get(key(s.infoHash,id));
      if(!report) return s;
      const pt=report.audio.find(x=>x==='pt-BR')||report.audio.find(x=>x==='pt'||x==='pt-PT');
      const sub=report.subtitles.some(x=>x==='pt-BR'||x==='pt');
      const kind=pt==='pt-BR'?'dub':sub?'leg':'unknown';
      return {...s,_audio:report,_verified:kind,_unverified:kind==='unknown'};
    })}));
  }
  return {store,annotate,read:(h,id)=>map.get(key(h,id))};
}

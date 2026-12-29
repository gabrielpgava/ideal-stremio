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
    if(!Number.isSafeInteger(next))throw Error('invalid video');
    yield [t[0],len[1],Math.min(next,end),next<=end,next];
    start=next;
  }
}
function mkv(b,total) {
  const header=[...ebml(b)][0];
  if(!header?.[3])throw Error('invalid video');
  const doc=[...ebml(b,header[1],header[2])].find(x=>x[0]===0x4282);
  if(!doc?.[3]||!['matroska','webm'].includes(b.toString('latin1',doc[1],doc[2])))throw Error('invalid video');
  let scale=1000000,duration;
  const result={format:'MKV',video:false,audio:[],subtitles:[]};
  for(const [root,a,z,,end] of ebml(b)) if(root===0x18538067&&end===total)
    for(const [tag,j,k,complete] of ebml(b,a,z)) {
      if(tag===0x1549a966&&complete)for(const [key,p,q,ok] of ebml(b,j,k)){
        if(!ok)throw Error('invalid video');
        if(key===0x2ad7b1&&q>p&&q-p<=6)scale=b.readUIntBE(p,q-p);
        if(key===0x4489)duration=q-p===4?b.readFloatBE(p):q-p===8?b.readDoubleBE(p):NaN;
      }
      if(tag!==0x1654ae6b||!complete)continue;
      for(const [entry,s,e,full] of ebml(b,j,k)) if(entry===0xae){
        if(!full)throw Error("invalid video");
        let type,language,ietf,name,codec,video;
        for(const [key,p,q,ok] of ebml(b,s,e)) { if(!ok||p===q)throw Error("invalid video");
          if(key===0x83) type=b[p];
          if(key===0x86) codec=b.toString('utf8',p,q);
          if(key===0xe0){
            const dimensions=new Map();
            for(const [field,start,end,done] of ebml(b,p,q)){
              if(!done)throw Error('invalid video');
              if([0xb0,0xba].includes(field)&&end>start&&end-start<=4)
                dimensions.set(field,b.readUIntBE(start,end-start));
            }
            video=[0xb0,0xba].every(x=>dimensions.get(x)>0&&dimensions.get(x)<=16384);
          }
          if(key===0x22b59c) language=b.toString('utf8',p,q);
          if(key===0x22b59d) ietf=b.toString('utf8',p,q);
          if(key===0x536e) name=b.toString('utf8',p,q);
        }
        if(type===1&&video&&/^V_(?:AV1|VP[89]|MPEG4\/ISO\/(?:AVC|ASP)|MPEGH\/ISO\/HEVC|MPEG2)$/.test(codec))result.video=true;
        if(type===2||type===17) result[type===2?'audio':'subtitles'].push(lang(ietf||language,name));
      }
    }
  result.duration=duration*scale/1e9;
  if(!(result.duration>0&&result.duration<=86400))throw Error('invalid video');
  return result;
}
function* atoms(b,start=0,end=b.length) {
  for(let i=0;i<4096&&start+8<=end;i++){
    let n=b.readUInt32BE(start),skip=8;
    if(n===1){if(start+16>end) return;n=Number(b.readBigUInt64BE(start+8));skip=16;}
    if(!Number.isSafeInteger(n)||n<skip) return;
    if(start+n>end&&end!==b.length)throw Error('invalid video');
    yield [b.toString('latin1',start+4,start+8),start+skip,start+n];
    start+=n;
  }
}
function mp4(b) {
  const result={format:'MP4',video:false,audio:[],subtitles:[]};
  for(const [tag,a,z] of atoms(b)) {
    if(tag!=='moov'||z>b.length) continue;
    for(const [t,j,k] of atoms(b,a,z)) if(t==='trak')
      for(const [m,s,e] of atoms(b,j,k)) if(m==='mdia') {
        let kind,language,codec,duration;
        for(const [key,p,q] of atoms(b,s,e)) {
          if(q>e||e>k||k>z)throw Error('invalid video');
          if(key==='minf')for(const [box,l,r] of atoms(b,p,q))if(box==='stbl'&&r<=q)
            for(const [atom,x,y] of atoms(b,l,r))if(atom==='stsd'&&y<=r&&y-x>=94&&b.readUInt32BE(x+4)>0)
              for(const [format,h,end] of atoms(b,x+8,y))if(end<=y&&end-h>=78&&b.readUInt16BE(h+24)&&b.readUInt16BE(h+26))codec=format;
          if(key==='hdlr'&&q>=p+12) kind=b.toString('ascii',p+8,p+12);
          if(key==='elng') language=b.toString('utf8',p+4,q).replace(/\0/g,'');
          if(key==='mdhd'&&b[p]<=1) {
            const scale=p+(b[p]?20:12);
            if(scale+(b[p]?12:8)>q)throw Error('invalid video');
            duration=(b[p]?Number(b.readBigUInt64BE(scale+4)):b.readUInt32BE(scale+4))/b.readUInt32BE(scale);
            const off=p+(b[p]===1?32:20);
            if(!language&&off+2<=q) {
              const num=b.readUInt16BE(off);
              language=String.fromCharCode(...[10,5,0].map(n=>96+((num>>n)&31)));
            }
          }
        }
        if(kind==='vide'&&duration>0&&duration<=86400&&/^(avc[13]|hvc1|hev1|av01|vp09|mp4v|dvhe|dvh1)$/.test(codec)){
          result.video=true;
          result.duration=duration;
        }
        if(kind==='soun')result.audio.push(lang(language));
        if(['text','subt','sbtl','clcp'].includes(kind))result.subtitles.push(lang(language));
      }
  }
  return result;
}

export function validResponse(r) {
  return !r.redirected&&!r.headers.has('location')&&
    /^(identity)?$/i.test(r.headers.get('content-encoding')??'')&&
    !/html|executable|javascript|zip|json/i.test(r.headers.get('content-type')??'');
}

export async function probeTracks(request,url) {
  let bytes=0,total;
  async function range(start) {
    const end=Math.min(start+cap-1,(total??Infinity)-1);
    const r=await request(url,{redirect:'error',headers:{Range:'bytes='+start+'-'+end,'Accept-Encoding':'identity'},
      signal:AbortSignal.timeout(9000)});
    const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers.get('content-range'));
    if(r.status!==206||!match||!validResponse(r)||!Number.isSafeInteger(+match[3])||
       +match[2]>=+match[3]||+match[2]<start||
       (r.headers.has('content-length')&&+r.headers.get('content-length')!==+match[2]-start+1)||+match[1]!==start||+match[2]>end||+match[3]<=cap*2||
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
  if(b.length>=4&&b.readUInt32BE(0)===0x1a45dfa3) result=mkv(b,total);
  else if(b.toString('latin1',4,8)==='ftyp'){
    const boxes=[...atoms(b)];
    if(!boxes.length||boxes[0][2]<16||boxes[0][2]>b.length||
       !boxes.some(([tag,p,q])=>tag==='mdat'&&q>p&&q<=total))throw Error('invalid video');
    result=mp4(b);
    if(!result.video) {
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
      const sub=report.subtitles.some(x=>x==='pt-BR'||x==='pt');
      const foreign=new Set(report.audio.map(x=>x.split('-')[0])
        .filter(x=>!['pt','und','mul','zxx'].includes(x)&&(!s._original||s._original===x)));
      const [subtitleAudio]=sub&&foreign.size===1?foreign:[];
      const kind=report.audio.includes('pt-BR')?'dub':subtitleAudio?'leg':'unknown';
      return {...s,_audio:report,_subtitleAudio:subtitleAudio,_verified:kind,_unverified:kind==='unknown'};
    })}));
  }
  return {store,annotate,read:(h,id)=>map.get(key(h,id))};
}

import {readFileSync,renameSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

const cap=256*1024;
const code=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[._ -]+/g,'-');
export function lang(tag,name='') {
  const c=code(tag),n=code(name).replace(/[()\[\]]/g,'-').replace(/-+/g,'-');
  if(/^(?:pt|por)-?br$/.test(c)) return 'pt-BR';
  if(/^(?:pt|por)-?pt$/.test(c)) return 'pt-PT';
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
        if(type===1&&video&&/^V_(?:AV1|VP[89]|MPEG4\/ISO\/(?:AVC|ASP)|MPEGH\/ISO\/HEVC|MPEG2)$/.test(codec)){
          result.video=true;
          result.codec=codec.split('/').pop().replace(/^V_/,'');
        }
        if(type===2||type===17) result[type===2?'audio':'subtitles'].push(lang(ietf||language,name));
      }
    }
  result.duration=duration*scale/1e9;
  if(!(result.duration>0&&result.duration<=86400))throw Error('invalid video');
  return result;
}
async function mp4(head,total,range) {
  const result={format:'MP4',video:false,audio:[],subtitles:[]};
  const chunks=[{offset:0,b:head}];
  let remaining=4096;
  function check(ok){if(!ok)throw Error('invalid video');}
  // Sample tables may span megabytes. Follow bounded box offsets instead of reading their payload.
  async function read(at,n){
    check(at>=0&&n>0&&at+n<=total);
    let chunk=chunks.find(x=>x.offset<=at&&at+n<=x.offset+x.b.length);
    if(!chunk){
      check(chunks.length<=8&&at>0);
      chunk={offset:at,b:await range(at,cap/8)};
      check(chunk.b.length>=n);
      chunks.push(chunk);
    }
    const pos=at-chunk.offset;
    return chunk.b.subarray(pos,pos+n);
  }
  async function* atoms(at,end){
    while(at<end){
      check(--remaining>=0&&at+8<=end);
      const b=await read(at,8);
      let size=b.readUInt32BE(),skip=8;
      if(size===1){
        check(at+16<=end);
        size=Number((await read(at+8,8)).readBigUInt64BE());skip=16;
      }
      check(Number.isSafeInteger(size)&&size>=skip&&size<=end-at);
      yield [b.toString('latin1',4,8),at+skip,at+size];
      at+=size;
    }
  }
  async function videoDescription(start,end){
    for await(const [tag,a,z] of atoms(start,end))if(tag==='stbl')
      for await(const [type,p,q] of atoms(a,z))if(type==='stsd'){
        check(q-p>=94);
        const count=(await read(p,8)).readUInt32BE(4);
        let found=false,entries=0;
        for await(const [codec,s,e] of atoms(p+8,q)){
          entries++;
          if(e-s<78||!/^(avc[13]|hvc1|hev1|av01|vp09|mp4v|dvhe|dvh1)$/.test(codec))continue;
          const dim=await read(s+24,4);
          if([dim.readUInt16BE(),dim.readUInt16BE(2)].every(x=>x>0&&x<=16384)){
            found=true;
            result.codec=codec;
          }
        }
        return found&&entries===count;
      }
    return false;
  }
  async function track(start,end){
    let kind,language,extended,name,duration,info;
    for await(const [key,p,q] of atoms(start,end)){
      if(key==='minf')info=[p,q];
      if(key==='hdlr'){
        check(!kind&&q-p>=12);
        const b=await read(p,Math.min(q-p,160));
        kind=b.toString('latin1',8,12);
        if(b.length>24)name=b.toString('utf8',24).split('\0')[0];
      }
      if(key==='elng'){
        check(q-p>4&&q-p<=68);
        extended=(await read(p+4,q-p-4)).toString('utf8').replace(/\0+$/,'');
      }
      if(key==='mdhd'){
        check(duration===undefined&&q-p>=24);
        const b=await read(p,Math.min(q-p,36));
        check(b[0]<=1&&(!b[0]||b.length===36));
        const scale=b[0]?20:12;
        duration=(b[0]?Number(b.readBigUInt64BE(scale+4)):b.readUInt32BE(scale+4))/b.readUInt32BE(scale);
        const num=b.readUInt16BE(b[0]?32:20);
        language=String.fromCharCode(...[10,5,0].map(n=>96+((num>>n)&31)));
      }
    }
    if(kind==='vide'&&duration>0&&duration<=86400&&info&&await videoDescription(...info)){
      result.video=true;
      result.duration=duration;
    }
    if(kind==='soun')result.audio.push(lang(extended||language,name));
    if(['text','subt','sbtl','clcp'].includes(kind))result.subtitles.push(lang(extended||language,name));
  }
  let movie=false,data=false;
  for await(const [tag,a,z] of atoms(0,total)){
    if(tag==='ftyp')check(a===8&&z>=16&&z<=head.length&&z%4===0&&
      /^(?:isom|iso[2-9]|mp4[12]|M4V |avc1|dash|MSNV)$/.test(head.toString('latin1',8,12)));
    if(tag==='mdat'&&z>a)data=true;
    if(tag!=='moov')continue;
    check(!movie);movie=true;
    for await(const [t,j,k] of atoms(a,z))if(t==='trak')
      for await(const [m,s,e] of atoms(j,k))if(m==='mdia')await track(s,e);
  }
  check(movie&&data&&result.video);
  return result;
}

export function validResponse(r) {
  return !r.redirected&&!r.headers.has('location')&&
    /^(identity)?$/i.test(r.headers.get('content-encoding')??'')&&
    !/html|executable|javascript|zip|json/i.test(r.headers.get('content-type')??'');
}

export async function probeTracks(request,url) {
  let bytes=0,total;
  const signal=AbortSignal.timeout(15000);
  async function range(start,length=cap) {
    const end=Math.min(start+length-1,(total??Infinity)-1);
    const r=await request(url,{redirect:'error',headers:{Range:'bytes='+start+'-'+end,'Accept-Encoding':'identity'},
      signal});
    const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers.get('content-range'));
    if(r.status!==206||!match||!validResponse(r)||!Number.isSafeInteger(+match[3])||
       +match[2]>=+match[3]||+match[2]<start||
       (r.headers.has('content-length')&&+r.headers.get('content-length')!==+match[2]-start+1)||+match[1]!==start||+match[2]>end||+match[3]<=cap*2||
       (total&&(total!==+match[3]||+match[2]!==end))||Number(r.headers.get('content-length'))>length){
      await r.body?.cancel();throw Error('range');
    }
    total=+match[3];
    const parts=[];
    let received=0;
    for await(const data of r.body){
      bytes+=data.length;
      if(bytes>cap*2||(received+=data.length)>length) throw Error('range');
      parts.push(data);
    }
    if(received!==Number(match[2])-start+1)throw Error('range');
    return Buffer.concat(parts);
  }
  const b=await range(0);
  let result;
  if(b.length>=4&&b.readUInt32BE(0)===0x1a45dfa3) result=mkv(b,total);
  else if(b.toString('latin1',4,8)==='ftyp') result=await mp4(b,total,range);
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
    const k=key(hash,id);
    if(JSON.stringify(map.get(k))===JSON.stringify(report))return;
    map.set(k,report);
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
  return {store,annotate,hasReports:()=>map.size>0,read:(h,id)=>map.get(key(h,id))};
}

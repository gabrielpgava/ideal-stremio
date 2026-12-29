// Read-only diagnostics for previously requested items. Never print API or media links.
import {readFileSync} from 'node:fs';
import {episodeFile} from '../src/episodes.mjs';
const id=process.argv[2];
if(!/^tt\d{5,12}(:\d{1,4}:\d{1,5})?$/.test(id??''))process.exit(1);
const read=file=>JSON.parse(readFileSync(file,'utf8'));
async function check(){
  const {key}=read('/etc/ideal-stremio/config.local.json');
  const {key:token,reason}=read('/var/lib/ideal-stremio/torbox.local.json');
  if(reason) return console.log('Paused');
  const streams=await (await fetch('http://127.0.0.1:7000/'+key+'/todos/1080/dual/stream/'+
    (id.includes(':')?'series':'movie')+'/'+id+'.json')).json();
  const hashes=streams.streams.filter(x=>x.infoHash).slice(0,5).map(x=>x.infoHash);
  async function call(path,params={}) {
    const link=path==='requestdl';
    const url=new URL('https://api.torbox.app/v1/api/torrents/'+path);
    url.search=new URLSearchParams(params);
    const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(10000),headers:link?{}:{authorization:'Bearer '+token}});
    const result=await r.json();
    if(!r.ok||!result.success) throw Error();
    return result.data;
  }
  const all=await call('mylist',{bypass_cache:true,limit:60});
  for(const hash of hashes){
    const item=all.find(t=>t.hash?.toLowerCase()===hash);
    if(!item){console.log('missing');continue;}
    const f=episodeFile(item.files,id);
    console.log(hashes.indexOf(hash),item.download_finished,item.files?.length,f?.id,
      item.files?.slice(0,3).map(x=>String(x.name).match(/\.[a-z0-9]{2,4}$/i)?.[0]??'?').join(','));
    if(!f)continue;
    const raw=await call('requestdl',{token,torrent_id:item.id,file_id:f.id,redirect:false});
    const u=new URL(raw);
    const parts=u.hostname.split('.');
    const host=parts.slice(-2).join('.');
    console.log(u.protocol,host.length<45&&!host.includes(token)?host:'?',u.port||'-',
      'secret',decodeURIComponent(raw).includes(token),'query',u.searchParams.size);
  }
}
check().catch(()=>{console.log('Diagnostics unavailable');process.exitCode=1;});

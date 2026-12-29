// Check already registered episode files without adding downloads or reporting private URLs.
import {readFileSync} from 'node:fs';
import {episodeFile,episodeId} from '../src/episodes.mjs';
import {probeTracks} from '../src/audio.mjs';
const [series,season,number]=process.argv.slice(2);
if(!/^[a-z0-9 ]{3,70}$/i.test(series)||!Number(season)||!Number(number))process.exit(1);
async function run(){
  const state=JSON.parse(readFileSync('/var/lib/ideal-stremio/torbox.local.json','utf8'));
  if(state.reason) return console.log('paused');
  const token=state.key;
  async function call(path,params) {
    const url=new URL('https://api.torbox.app/v1/api/torrents/'+path);
    url.search=new URLSearchParams(params);
    const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(9500),
      headers:path==='requestdl'?{}:{authorization:'Bearer '+token}});
    const data=await r.json();
    if(!r.ok||!data.success) throw Error();
    return data.data;
  }
  const list=await call('mylist',{bypass_cache:true,limit:60});
  const normalize=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
  for(const item of list) {
    if(!item.download_finished||item.files?.length!==1) continue;
    const name=item.files[0].name;
    const tag=episodeId(name)??episodeId(item.name);
    if(!tag||tag.season!==+season||tag.number!==+number||
      ![name,item.name].some(n=>normalize(n).includes(normalize(series))))continue;
    const size=(item.size/1073741824).toFixed(2);
    const f=episodeFile(item.files,'series:'+season+':'+number);
    if(!f){console.log(size,'refused',/\.exe$/i.test(name)?'exe':'unknown');continue;}
    const target=new URL(await call('requestdl',{token,torrent_id:item.id,file_id:f.id,redirect:false}));
    if(target.protocol!=='https:'||target.port||target.username||target.password||
       !/(^|\.)(tb-cdn\.cx|torbox\.app|torboxcdn\.com|torboxcdn\.net)$/.test(target.hostname)) continue;
    const data=await probeTracks(fetch,target).catch(()=>null);
    console.log(size,data?.format??'unreadable',data?.bytes??0,'audio',data?.audio.join(','),'subs',data?.subtitles.join(',').slice(0,55));
  }
}
run().catch(()=>{console.log('Falha ao ler metadados.');process.exitCode=1;});

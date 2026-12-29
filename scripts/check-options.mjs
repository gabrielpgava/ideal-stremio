// Run on the VPS. The prefetch marker prevents the diagnostic from starting an audio scan.
import {readFileSync} from 'node:fs';
try {
  const {key}=JSON.parse(readFileSync('/etc/ideal-stremio/config.local.json','utf8'));
  const origin='http://127.0.0.1:7000';
  async function query(path){
    const res=await fetch(origin+'/'+key+'/'+path,{headers:{purpose:'prefetch'},redirect:'error',signal:AbortSignal.timeout(20000)});
    if(!res.ok)throw Error();
    return res.json();
  }
  for(const id of process.argv.slice(2,8)){
    if(!/^tt\d{5,12}(:\d{1,4}:\d{1,5})?$/.test(id))continue;
    if(process.argv.includes('--coverage')){
      const owner=readFileSync('/etc/ideal-stremio/owner','utf8').trim();
      const res=await fetch(origin+'/'+key+'/torbox',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{origin,'content-type':'application/json','x-ideal-owner':owner},
        body:JSON.stringify({action:'coverage',id})});
      if(!res.ok)throw Error();
      const {warm,total,sources}=await res.json();
      console.log(id,warm?'índice pronto':'nova consulta','| candidatos, cache, arquivo seguro, título, duplo, analisado');
      for(const x of [...sources,total])console.log(x.label??'Sem duplicatas',x.candidates,x.cached,x.safe,x.matched,x.dual,x.analyzed);
      continue;
    }
    const path='/2160/dual/stream/'+(id.includes(':')?'series':'movie')+'/'+id+'.json';
    const t=Date.now();
    const counts=await Promise.all(['dub','leg'].map(async mode=>{
      const {streams}=await query(mode+path);
      if(streams.some(x=>x.infoHash||x.externalUrl||(id!=='tt1727587'&&!x.url?.startsWith(origin+'/play/'))))throw Error();
      return mode+'='+streams.length+' prováveis='+streams.filter(x=>x.name.includes('provável')).length;
    }));
    console.log(id,...counts,Date.now()-t+'ms');
  }
  console.log('TorBox',(await query('torbox')).state);
  const rows=JSON.parse(readFileSync('/var/lib/ideal-stremio/audio-quota.local.json','utf8'));
  console.log('Reservas em 24h',rows.filter(x=>x.at>Date.now()-86400000).length);
}catch{console.log('Diagnóstico incompleto.');process.exitCode=1;}

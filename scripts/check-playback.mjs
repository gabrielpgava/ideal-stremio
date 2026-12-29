// A short local range probe only. No personal URLs or API keys in the output.
import {readFileSync} from 'node:fs';
const id=process.argv[2];
if(!/^tt\d{5,12}(:\d{1,4}:\d{1,5})?$/.test(id??''))process.exit(1);
async function main() {
  const {key}=JSON.parse(readFileSync('/etc/ideal-stremio/config.local.json','utf8'));
  const origin='http://127.0.0.1:7000';
  const path='/todos/1080/dual/stream/'+(id.includes(':')?'series':'movie')+'/'+id+'.json';
  const {streams}=await (await fetch(origin+'/'+key+path)).json();
  console.log('options',streams.length,'p2p',streams.filter(x=>x.infoHash).length,'external',streams.filter(x=>x.externalUrl).length);
  for(const s of streams){
    console.log(s.name.replace('\n',' '),s.description.match(/\b\d+(?:[.,]\d+)? GB\b/)?.[0]??'');
    if(!s.url?.startsWith(origin+'/play/')||!process.argv.includes('--range')) continue;
    const r=await fetch(s.url,{headers:{range:'bytes=0-4095'},redirect:'manual',signal:AbortSignal.timeout(25000)});
    console.log(r.status,r.headers.get('content-type'),r.headers.get('content-length'),r.headers.has('location')?'redirect':'private');
    await r.body?.cancel();
    break;
  }
}
main().catch(()=>{console.log('Falha ao testar a reprodução.');process.exitCode=1;});

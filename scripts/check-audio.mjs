// Run locally on the VPS as administrator. No keys, file names or links are logged.
import {readFileSync} from 'node:fs';
const id=process.argv[2];
if(!/^tt\d{5,12}(:\d{1,4}:\d{1,5})?$/.test(id??'')) process.exit(1);
try{
  const dir='/etc/ideal-stremio/';
  const {key}=JSON.parse(readFileSync(dir+'config.local.json','utf8'));
  const owner=readFileSync(dir+'owner','utf8').trim();
  const origin='http://127.0.0.1:7000';
  const r=await fetch(origin+'/'+key+'/torbox',{method:'POST',headers:{'content-type':'application/json',origin,
    'x-ideal-owner':owner},body:JSON.stringify({action:'scan',id,limit:Number(process.argv[3])})});
  if(!r.ok)throw Error();
  const {reports,status}=await r.json();
  console.log('TorBox',status.state,status.reason??'',reports.length);
  for(const f of reports) console.log(f.stage??f.format,f.bytes??0,'A',f.audio?.join(',')??'-',
    'S',f.subtitles?.join(',').slice(0,55)??'-',f.saved?'saved':'');
}catch{console.log('Falha ao consultar o servidor local.');process.exitCode=1;}

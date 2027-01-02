import {resolutions} from '../src/profiles.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {app} from '../src/server.mjs';
import {selectStreams} from '../src/filter.mjs';
import {catalogs,defaults,validate} from '../src/preferences.mjs';
import {discovery,shelves} from '../src/shelves.mjs';

const item=(id,title,size=1)=>({title,infoHash:String(id).repeat(40),_sizeBytes:size*1024**3});
function choose(streams,options={}){
  return selectStreams([{label:'Teste',streams}],{...defaults,mode:'todos',
    cached:new Set(streams.map(s=>s.infoHash)),playback:h=>'https://example.org/'+h,...options}).filter(s=>s.url);
}
test('O idioma pode recuperar uma qualidade menor sem romper limites ou repetir arquivos',()=>{
  const rows=[item(1,'Dublado 720p'),item(2,'Dublado 1080p',11),item(3,'Legendado 1080p'),
    item(4,'Dublado 2160p'),item(5,'Dublado 1080p Dual'),item(6,'Dublado 1080p',0)];
  const p={qualities:[1080],allowDual:false,priority:'leg'};
  const list=choose([...rows,rows[0]],p);
  assert.equal(list.length,2);
  assert.match(list[0].name,/Legendado/);
  assert.match(list[1].name,/Dublado.*\n720p/);
  assert.equal(choose(rows,{...p,fallback:false}).length,1);
  assert.equal(choose(rows,{...p,mode:'dub',fallback:false}).length,0);
  assert.equal(choose(rows,{...p,maxGB:0}).length,3);
});

test('Ordena por áudio confirmado e qualidade preferida e limita as opções por resolução e idioma',()=>{
  const rows=[1,2,3,4,5].map(i=>item(i,'Dublado 1080p'));
  rows.push(item(6,'Dublado 720p'),{...item(7,'480p'),_audio:{audio:['pt-BR'],subtitles:[],format:'MKV',codec:'AVC'},_verified:'dub'});
  const p={preferred:720,style:'detailed'};
  const list=choose(rows,p);
  assert.equal(list.length,5);
  assert.match(list[0].name,/480p/);
  assert.match(list[0].description,/português do Brasil · H.264 · MKV/);
  assert.match(list[1].name,/720p/);
  assert.equal(choose(rows,{...p,maxPerGroup:0}).length,7);
  assert.equal(choose(rows,{...p,style:'compact'})[0].description,'');
  assert.match(choose(rows)[1].name,/provável/);
  for(const invalid of [{qualities:[]},{qualities:[1080,2160]},{maxPerGroup:-1},{maxGB:'10'},
    {catalogs:['br','br']},{catalogs:['bad']},{allowDual:1},{style:'html'},{token:'x'}])
    assert.throws(()=>validate({...defaults,...invalid}));
});

test('Preferências privadas sobrevivem ao reinício, com rotação e isolamento por instalação',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'ideal-07-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const request=async u=>{
    if(u.hostname==='cinemeta-catalogs.strem.io')return Response.json({metas:[{type:'series',id:'tt1234567',name:'Verão'}]});
    if(u.hostname==='v3.sg.media-imdb.com')return Response.json({d:[]});
    throw Error('offline');
  };
  async function start(){
    const server=app({native:true,key:'a'.repeat(48)},request,{directory,owner:'b'.repeat(40)});
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(()=>server.close());
    return 'http://127.0.0.1:'+server.address().port;
  }
  let origin=await start();
  const entry=async()=>new URL((await fetch(origin+'/configure',{redirect:'manual'})).headers.get('location'),origin);
  const a=await entry(),b=await entry();
  const root=a.pathname.replace(/configure$/,'');
  const post=(body,token=a.hash.slice(8))=>fetch(origin+root+'preferences',{method:'POST',body:JSON.stringify(body),
    headers:{origin,'X-Ideal-Owner':token,'Content-Type':'application/json'}});
  const settings={...defaults,preferred:720,ceiling:720,qualities:[720],catalogs:['series','ready']};
  const save={action:'save',settings};
  assert.equal((await post(save,b.hash.slice(8))).status,404);
  assert.equal((await post({...save,settings:{...settings,priority:'fake'}})).status,400);
  assert.equal((await post(save)).status,200);
  assert.equal(statSync(join(directory,'preferences',root.split('/')[1]+'.local.json')).mode&0o777,0o600);
  origin=await start();
  assert.deepEqual((await (await post({action:'read'})).json()).saved.settings,settings);
  const base=origin+root,route='dub/1080/dual/';
  const manifest=await (await fetch(base+route+'manifest.json')).json();
  assert.match(manifest.description,/720p/);
  assert.deepEqual(manifest.catalogs.map(x=>x.id),['ideal-series','ideal-ready']);
  assert.equal((await fetch(base+route+'catalog/movie/ideal-series.json')).status,404);
  assert.equal((await fetch(base+route+'catalog/movie/ideal-open.json')).status,404);
  const series=await (await fetch(base+route+'catalog/series/ideal-series/search=verao.json')).json();
  assert.equal(series.metas[0].name,'Verão');
  const ping=await (await post({action:'ping'})).json();
  assert.ok(ping.services.some(x=>x.ok&&x.ms>=0));
  assert.equal((await post({action:'test',id:'bad'})).status,404);
  const report=await (await post({action:'test',id:'tt1234567:2:3'})).json();
  assert.equal(report.count,0);
  const {token}=await (await post({...save,action:'rotate'})).json();
  assert.equal((await fetch(base+route+'manifest.json')).status,404);
  assert.equal((await fetch(base+token+'/'+route+'manifest.json')).status,200);
  assert.equal((await fetch(origin+b.pathname.replace('configure',route+'manifest.json'))).status,200);
});

test('Listas temáticas compartilham dados públicos e disponibilidade exige arquivo no cache',async()=>{
  const movie={id:'tt1234567',name:'Verão',type:'movie',imdbRating:'8.5',released:new Date().toISOString(),
    genres:['Family','Drama','Action','Horror']};
  let calls=0;
  const discover=discovery(async u=>{
    calls++;
    if(u.hostname==='query.wikidata.org')return Response.json({results:{bindings:[{imdb:{value:movie.id},filmLabel:{value:movie.name}}]}});
    return Response.json({metas:[movie,movie,{...movie,id:'bad'}]});
  });
  const row={imdb:movie.id,name:'Verão '+new Date().getFullYear()+' Dublado WEB-DL 1080p',seeders:1,category:201,info_hash:'a'.repeat(40)};
  const files=new Map([[row.info_hash,{name:'verao.mkv',size:1024}]]);
  const shelf=shelves(async()=>Response.json([row]),{id:'tt1234568'},{catalogFiles:async()=>files,annotate:b=>b},discover);
  const list=catalog=>shelf.list('dub',{...defaults,mode:'dub',catalog});
  for(const key of Object.keys(catalogs).filter(x=>!['series','language'].includes(x))){
    assert.deepEqual((await list(key)).map(x=>x.id),[movie.id],key);
  }
  assert.equal(calls,2);
  files.clear();
  assert.deepEqual(await list('ready'),[]);
});

test('Cada idioma recebe três opções por resolução, sem repetir arquivos',()=>{
  const streams=['Dublado','Legendado'].flatMap(lang=>['4K','1080p','720p'].flatMap(q=>
    Array.from({length:4},(_,i)=>({title:lang+' '+q,url:'https://example.org/'+lang+'/'+q+'/'+i+'.mp4'}))));
  const list=choose([...streams,...streams],{ceiling:2160,qualities:[2160,1080,720]});
  assert.equal(list.length,18);
  assert.equal(new Set(list.map(s=>s.url)).size,18);
  for(const name of new Set(list.map(s=>s.name)))assert.equal(list.filter(s=>s.name===name).length,3);
});

test('Limites personalizados separam outras, desconhecidas e resoluções baixas',()=>{
  const {maxPerGroup,...base}=defaults;
  const limits=Object.fromEntries(resolutions.map(q=>[q,1]));
  limits[720]=2;
  limits[0]=0;
  const p=validate({...base,limits,ceiling:9999,preferred:720,qualities:[720,360,240,144,-1,0],fallback:false});
  const streams=['4K','3840x2160','3840×1600','2160p60','8K','1440p','576p','480p','360p','240p','144p','900p','800p',
    '720p','720p','720p','','',''].map((q,i)=>({title:'Dublado '+q,url:'https://example.org/'+i+'.mp4'}));
  const names=choose(streams,p).map(x=>x.name.split('\n')[1]);
  assert.deepEqual(names,['720p','720p','900p','360p','240p','144p',...Array(3).fill('Resolução desconhecida')]);
  assert.deepEqual(choose(streams.filter(x=>!x.title.includes('720')),validate({...p,ceiling:720,qualities:[720]})),[]);
  for(const value of [-1,1.5,'1',null])assert.throws(()=>validate({...p,limits:{...limits,720:value}}));
  assert.throws(()=>validate({...p,limits:{}}));
  assert.throws(()=>validate({...p,fallback:true}));
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,statSync,chmodSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {torBox} from '../src/torbox.mjs';
import {app} from '../src/server.mjs';
import {defaults} from '../src/preferences.mjs';
import {mkv} from '../fixtures/video.mjs';

const key='only-mock-00000000000';
const id='tt1234567';
const hash=i=>i.toString(16).padStart(40,'0');
const file={name:'Garden.2025.Dual.1080p.mkv',size:1000000,id:0};
const ok=data=>Response.json({success:true,data});
function fake(t){
  const directory=mkdtempSync(join(tmpdir(),'ideal-quota-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const path=join(directory,'audio-quota.local.json');
  writeFileSync(path,'[]',{mode:0o600});
  const state={directory,path,now:Date.now(),clock:()=>state.now,adds:[],ranges:[],list:[],checks:0,lookups:0};
  state.request=async(u,options)=>{
    if(typeof u==='string'){
      assert.equal(u,'https://test.tb-cdn.earth/test');
      assert.equal(options.redirect,'error');
      state.ranges.push(options.headers.Range);
      const data=mkv();
      return new Response(data,{status:206,headers:{'content-range':'bytes 0-'+(data.length-1)+'/1000000'}});
    }
    if(u.hostname==='v3.sg.media-imdb.com')return Response.json({d:[{id,l:'Garden',y:2025}]});
    if(u.hostname==='query.wikidata.org')return Response.json({results:{bindings:[{lang:{value:'en'}}]}});
    if(u.hostname==='torrents-csv.com')return Response.json({torrents:[1,2,3].map(i=>({
      name:'Garden 2025 1080p Dual',infohash:hash(i),seeders:7}))});
    if(u.hostname!=='api.torbox.app')throw Error('indisponível');
    switch(u.pathname.split('/').pop()){
      case 'me':return ok({plan:1});
      case 'checkcached':
        state.checks++;
        return ok(u.searchParams.get('hash').split(',').map(h=>({hash:h,files:state.files??[file]})));
      case 'mylist':
        if(u.searchParams.has('id'))return ok(state.list.find(x=>x.id===+u.searchParams.get('id')));
        state.lookups++;
        const offset=Number(u.searchParams.get('offset'));
        return ok(state.list.slice(offset,offset+Number(u.searchParams.get('limit'))));
      case 'createtorrent':{
        const h=options.body.get('magnet').slice(-40);
        state.adds.push(h);
        assert.equal(options.body.get('seed'),'3');
        assert.equal(options.body.get('allow_zip'),'false');
        assert.equal(options.body.get('add_only_if_cached'),'true');
        if(state.pause)return Response.json({success:false,error:'BANDWIDTH_LIMIT'});
        return ok({torrent_id:1,details:{id:1,download_finished:true,hash:h,files:state.after??[file]}});
      }
      case 'requestdl':return ok('https://test.tb-cdn.earth/test');
      default:throw Error('fora do escopo');
    }
  };
  state.open=async()=>{state.box=torBox(state);await state.box.configure('save',key)};
  state.run=(title,...ids)=>state.box.automatic(title,ids.map(n=>({hash:hash(n),allowNew:true,expected:file})));
  return state;
}

test('Cotas compartilhadas entre filtros, concorrência, reinício e janela móvel de 24 horas',async t=>{
  const s=fake(t);
  await s.open();
  await Promise.all([s.run(id,1,2,3),s.run(id,1,2,3),s.run('tt1234568',4,5,6)]);
  assert.deepEqual(s.adds,[1,2,4,5].map(hash));
  await s.open();
  await s.run(id,1,2,3);
  await s.run('tt1234569',7,8,9);
  assert.deepEqual(s.adds,[1,2,4,5,7].map(hash));
  assert.equal(s.ranges.length,5);
  assert.ok(s.ranges.every(r=>r==='bytes=0-262143'));
  const data=readFileSync(s.path,'utf8');
  for(const secret of [id,key,hash(1),file.name])assert.ok(!data.includes(secret));
  assert.equal(statSync(s.path).mode&0o777,0o600);
  s.now+=24*60*60*1000+1;
  await s.open();
  await s.run(id,1,2,3);
  assert.deepEqual(s.adds,[1,2,4,5,7,3].map(hash));
});

test('Não registra o já existente e recusa pacotes contaminados, arquivo trocado e conta em pausa',async t=>{
  const s=fake(t);
  await s.open();
  s.list=[{id:4,hash:hash(2),download_finished:true,files:[file]}];
  await s.run(id,2);
  assert.deepEqual(s.adds,[]);
  assert.equal(s.ranges.length,1);
  s.files=[file,{name:'atalho.url'}];
  await s.run('tt1234568',1);
  s.files=[{...file,size:2000000}];
  await s.run('tt1234569',3);
  assert.equal(s.adds.length,0);
  s.files=[file];s.after=[file,{name:'inofensivo.exe'}];
  await s.run('tt1234570',4);
  assert.equal(s.adds.length,1);
  assert.equal(s.ranges.length,1);
  s.pause=true;
  await s.run('tt1234571',5,6);
  assert.equal(s.box.status().state,'paused');
  assert.deepEqual(s.adds,[hash(4),hash(5)]);
  assert.equal(s.ranges.length,1);
});

test('Desativado por padrão e falha fechada com controle ausente, público ou corrompido',async t=>{
  const s=fake(t);
  await s.open();
  chmodSync(s.path,0o644);await s.run(id,1);
  chmodSync(s.path,0o600);writeFileSync(s.path,'[{}]');await s.run(id,1);
  writeFileSync(s.path,'quebrado');await s.run(id,1);
  rmSync(s.path);await s.run(id,1);
  assert.equal(s.lookups+s.adds.length+s.ranges.length,0);
});

test('Apenas o par de fichas inicia a análise. A abertura seguinte usa duas faixas verificadas',async t=>{
  const s=fake(t);
  await s.open();
  const secret='a'.repeat(48);
  const server=app({key:secret,native:true},s.request,{directory:s.directory,owner:'b'.repeat(40)});
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  const origin='http://127.0.0.1:'+server.address().port;
  const get=(mode,opts={})=>fetch(origin+'/'+secret+'/'+mode+'/1080/dual/stream/movie/'+id+'.json',opts);
  await get('dub',{method:'HEAD'});
  await get('dub',{headers:{purpose:'prefetch'}});
  await get('leg');
  assert.equal(s.lookups,0);
  await get('dub');
  for(let n=0;n<30&&s.ranges.length<2;n++)await new Promise(r=>setTimeout(r,10));
  assert.equal(s.lookups,1);
  assert.equal(s.adds.length,2);
  const body=await (await get('leg')).json();
  assert.equal(body.streams.length,2);
  assert.ok(body.streams.every(x=>x.name.includes('Legendado')&&!x.name.includes('provável')&&x.url.startsWith(origin+'/play/')));
  assert.doesNotMatch(JSON.stringify(body),/infoHash|tb-cdn|magnet|only-mock/);
  assert.deepEqual((await (await get('dub')).json()).streams,[]);
  await fetch(body.streams[0].url,{method:'HEAD'});
  const reservation=await fetch(origin+'/internal/update',{method:'POST',headers:{'x-ideal-owner':'b'.repeat(40)}});
  assert.equal(reservation.status,409);
});

test('Análise manual e automática usam a mesma cota e preservam o acesso a dados salvos',async t=>{
  const s=fake(t);
  await s.open();
  await s.run(id,1,2);
  const ticket=n=>s.box.ticket(hash(n),id,'https://example.test',false,file).split('/').pop();
  assert.equal((await s.box.scan(ticket(3))).stage,'limite');
  assert.equal((await s.box.scan(ticket(1))).saved,true);
  assert.equal(s.adds.length,2);
  assert.equal(s.ranges.length,2);
});

test('UUIDs isolam contas, pares de idiomas, administração, tickets e cotas persistentes',async t=>{
  const s=fake(t);
  await s.open();
  const secret='a'.repeat(48),owner='b'.repeat(40);
  const start=async()=>{
    const server=app({key:secret,native:true},s.request,{directory:s.directory,owner});
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(()=>server.close());
    return 'http://127.0.0.1:'+server.address().port;
  };
  let origin=await start();
  async function create(){
    const r=await fetch(origin+'/configure',{redirect:'manual'});
    assert.equal(r.status,302);
    assert.match(r.headers.get('cache-control'),/no-store/);
    const u=new URL(r.headers.get('location'),origin);
    const uuid=u.pathname.split('/')[1];
    assert.match(uuid,/^[a-f0-9-]{36}$/);
    const token=new URLSearchParams(u.hash.slice(1)).get('torbox');
    assert.notEqual(token,owner);
    assert.equal((await fetch(u)).status,200);
    return {uuid,token};
  }
  const a=await create(),b=await create();
  assert.notEqual(a.uuid,b.uuid);
  const status=async p=>(await (await fetch(origin+'/'+p.uuid+'/torbox')).json()).state;
  const post=(p,token,action='save')=>fetch(origin+'/'+p.uuid+'/torbox',{method:'POST',
    headers:{origin,'x-ideal-owner':token,'content-type':'application/json'},
    body:JSON.stringify({action,key:key+p.uuid})});
  const get=async(p,mode,route='manifest.json')=>(await fetch(origin+'/'+p.uuid+'/'+mode+'/1080/dual/'+route)).json();
  assert.equal(await status(a),'off');
  assert.equal(await status(b),'off');
  assert.notEqual((await get(a,'dub')).id,(await get(b,'dub')).id);
  assert.equal((await post(a,b.token)).status,404);
  assert.equal((await post({uuid:secret},a.token,'remove')).status,404);
  assert.equal((await post(a,a.token)).status,200);
  assert.equal(await status(b),'off');
  assert.equal((await post(b,b.token)).status,200);
  const stream='stream/movie/'+id+'.json';
  await get(a,'dub',stream);
  await get(b,'leg',stream);
  assert.equal(s.lookups,0);
  await get(a,'leg',stream);
  await get(b,'dub',stream);
  for(let n=0;n<60&&s.ranges.length<4;n++)await new Promise(r=>setTimeout(r,10));
  const first=await get(a,'leg',stream);
  assert.ok(first.streams.length>0&&first.streams.every(x=>x.url.startsWith(origin+'/'+a.uuid+'/play/')));
  assert.equal((await fetch(first.streams[0].url.replace(a.uuid,b.uuid))).status,503);
  for(const p of [a,b]){
    const rows=JSON.parse(readFileSync(join(s.directory,p.uuid,'audio-quota.local.json')));
    assert.equal(rows.length,2);
  }
  assert.deepEqual(JSON.parse(readFileSync(s.path)),[]);
  const preferences=(action,settings)=>fetch(origin+'/'+a.uuid+'/preferences',{method:'POST',
    headers:{origin,'x-ideal-owner':a.token,'content-type':'application/json'},
    body:JSON.stringify({action,settings})});
  const settings={...defaults,style:'detailed'};
  assert.equal((await preferences('save',{...settings,ceiling:720,preferred:720,qualities:[720]})).status,200);
  assert.deepEqual((await get(a,'leg',stream)).streams,[]);
  assert.equal((await preferences('save',settings)).status,200);
  const cards=(await get(a,'leg',stream)).streams;
  assert.equal(cards.length,1);
  const [card]=cards;
  assert.match(card.description,/Áudio verificado/);
  const rotated=await (await preferences('rotate',settings)).json();
  assert.equal((await fetch(card.url)).status,503);
  assert.equal((await fetch(origin+'/'+a.uuid+'/leg/1080/dual/manifest.json')).status,404);
  assert.equal((await fetch(origin+'/'+a.uuid+'/'+rotated.token+'/leg/1080/dual/manifest.json')).status,200);
  origin=await start();
  assert.equal(await status(a),'pending');
  assert.equal((await post(a,a.token,'remove')).status,200);
  assert.equal(await status(a),'off');
  assert.equal(await status(b),'pending');
  assert.equal(await status({uuid:secret}),'pending');
});

test('Episódio analisado volta sem índice, com cache atual e sem novo cadastro',async t=>{
  const s=fake(t),ep=id+':2:3';
  const video={...file,name:'Garden.S02E03.1080p.Dual.mkv'};
  s.files=[video];
  s.list=[{id:4,hash:hash(1),download_finished:true,files:s.files}];
  const {trackStore}=await import('../src/audio.mjs');
  const {nativeResolver}=await import('../src/native.mjs');
  trackStore(s.directory).store(hash(1),ep,{video:true,total:video.size,audio:['pt-BR','en'],subtitles:['pt']});
  await s.open();
  const resolve=nativeResolver(s.request,s.box);
  const get=(mode='dub',episode=ep)=>resolve('series',episode,{mode,ceiling:1080,origin:'https://example.test'});
  const [dub,leg]=await Promise.all([get(),get('leg')]);
  assert.equal(s.lookups,1);
  assert.equal(dub.length,1);
  assert.equal(leg.length,1);
  assert.match(dub[0].name,/Dublado\n1080p/);
  assert.match(leg[0].name,/Legendado\n1080p/);
  assert.equal(s.ranges.length,0);
  assert.deepEqual(await get('dub',id+':2:4'),[]);
  assert.ok(await s.box.play(leg[0].url.split('/').pop()));
  assert.deepEqual(s.adds,[]);
  for(const files of [[],[video,{name:'atalho.url'}],[{...video,size:99}],
    [{...video,name:'Outra.S02E03.1080p.mkv'}],[{...video,name:'Garden.S02E04.1080p.mkv'}]]){
    s.files=files;
    assert.deepEqual(await get(),[]);
  }
  s.files=[video];s.list=[];
  await s.box.configure('save',key+'2');
  assert.deepEqual(await get(),[]);
});

test('Filme antigo na terceira página volta após reinício sem índice externo ou novo cadastro',async t=>{
  const s=fake(t);
  const {trackStore}=await import('../src/audio.mjs');
  const {nativeResolver}=await import('../src/native.mjs');
  const tracks=trackStore(s.directory);
  const report={video:true,total:file.size,audio:['pt-BR','en'],subtitles:['pt']};
  tracks.store(hash(201),id,report);
  const history=join(s.directory,'tracks.local.json');
  const rows=JSON.parse(readFileSync(history));
  for(let i=0;i<500;i++)rows.push([i.toString(16).padStart(64,'0'),report]);
  writeFileSync(history,JSON.stringify(rows));
  trackStore(s.directory).store(hash(202),id,report);
  assert.deepEqual(trackStore(s.directory).read(hash(201),id),report);
  s.list=Array.from({length:201},(_,i)=>({hash:hash(i+1),id:i+1,download_finished:true,files:[file]}));
  const request=async(u,opts)=>u.hostname==='torrents-csv.com'?Response.json({torrents:[]}):s.request(u,opts);
  const get=async mode=>nativeResolver(request,s.box)('movie',id,{mode,ceiling:1080,origin:'https://example.test'});
  await s.open();
  const [dub,leg]=await Promise.all([get('dub'),get('leg')]);
  assert.equal(dub.length,1);
  assert.equal(leg.length,1);
  assert.equal(s.lookups,3);
  const path=join(s.directory,'library.local.json');
  assert.equal(statSync(path).mode&0o777,0o600);
  const data=readFileSync(path,'utf8');
  assert.equal(JSON.parse(data).rows.length,201);
  for(const secret of [key,file.name,id,'https://'])assert.ok(!data.includes(secret));
  await s.open();
  const [again]=await get('dub');
  assert.ok(await s.box.play(again.url.split('/').pop()));
  assert.equal(s.lookups,3);
  assert.deepEqual(s.adds,[]);
  s.files=[{...file,name:'Garden.2024.Dual.1080p.mkv'}];
  assert.deepEqual(await get('dub'),[]);
  s.now+=601000;
  s.files=[file];s.list=[];
  assert.deepEqual(await get('dub'),[]);
  assert.equal(s.lookups,4);
});

test('Uma nova análise entra no índice de imediato e continua após reiniciar',async t=>{
  const s=fake(t);
  await s.open();
  await s.run(id,1);
  await s.open();
  assert.deepEqual((await s.box.registeredMedia(id)).map(x=>x.infoHash),[hash(1)]);
  assert.equal(s.lookups,1);
  assert.deepEqual(s.adds,[hash(1)]);
});

test('Falha na segunda página mantém o índice completo e suspende a conta',async t=>{
  const s=fake(t);
  s.list=Array.from({length:101},(_,i)=>({hash:hash(i+1),id:i+1,download_finished:true,files:[file]}));
  const request=s.request;
  let fail=false;
  s.request=(u,opts)=>fail&&u.searchParams?.get('offset')==='100'
    ?Response.json({success:false,error:'LIMIT'},{status:429}):request(u,opts);
  await s.open();
  await s.run(id,101);
  const path=join(s.directory,'library.local.json');
  const saved=readFileSync(path,'utf8');
  assert.equal(JSON.parse(saved).rows.length,101);
  fail=true;s.now+=601000;
  assert.deepEqual(await s.box.registeredMedia(id),[]);
  assert.equal(s.box.status().state,'paused');
  assert.equal(readFileSync(path,'utf8'),saved);
  assert.deepEqual(s.adds,[]);
});

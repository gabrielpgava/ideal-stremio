import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,statSync,chmodSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {torBox} from '../src/torbox.mjs';
import {app} from '../src/server.mjs';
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
        state.lookups++;
        return ok(state.list);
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

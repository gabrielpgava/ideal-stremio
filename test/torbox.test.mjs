import {mkv} from '../fixtures/video.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {torBox} from '../src/torbox.mjs';
import {app} from '../src/server.mjs';

const key='fake-api-key-for-local-tests';
const hash='b'.repeat(40);
const ok=data=>Response.json({success:true,error:null,data});
function setup(t) {
  const directory=mkdtempSync(join(tmpdir(),'ideal-test-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const c={directory,cdnRequests:0,now:Date.now(),calls:[],plan:1,clock:()=>c.now,request:async (u,opts)=>{
    if(typeof u==='string') {
      c.cdnRequests++;
      assert.equal(opts.redirect,'error');
      assert.equal(u,c.target??'https://demo.tb-cdn.cx/'+key+'/file.mkv');
      const data=mkv();
      const video=Buffer.concat([data,Buffer.alloc(262144-data.length)]);
      const chunk=opts.headers.range?video.subarray(0,4):video;
      return new Response(chunk,{status:206,headers:{'content-range':'bytes 0-'+(chunk.length-1)+'/1000000'}});
    }
    const method=u.pathname.split('/').pop();
    c.calls.push(method);
    if(u.hostname!=='api.torbox.app') throw Error('host inesperado');
    if(method!=='requestdl') assert.equal(opts.headers.authorization,'Bearer '+key);
    if(c.fail===method) return Response.json({success:false,error:c.error??'ACTIVE_LIMIT'},
      {status:c.code??200,headers:{'retry-after':c.wait??'0'}});
    if(method==='me') return ok({plan:c.plan,premium_expires_at:c.expiry});
    if(method==='checkcached') return ok(u.searchParams.get('hash').includes(hash)?[{hash,files:[{name:'film.mkv'}]}]:[]);
    if(method==='createtorrent'){
      assert.equal(opts.body.get('add_only_if_cached'),'true');
      assert.equal(opts.body.get('seed'),'3');
      assert.equal(opts.body.get('magnet'),'magnet:?xt=urn:btih:'+hash);
      return ok({torrent_id:42});
    }
    if(method==='myitem') return ok({hash,id:42,files:c.files??[{id:0,name:'film.mkv'}]});
    if(method==='requestdl') {
      assert.equal(u.searchParams.get('token'),key);
      assert.equal(u.searchParams.get('torrent_id'),'42');
      assert.equal(u.searchParams.get('file_id'),String(c.file??0));
      assert.equal(opts.redirect,'error');
      return ok(c.target??'https://demo.tb-cdn.cx/'+key+'/file.mkv');
    }
    throw Error('Método inesperado');
  }};
  c.box=torBox(c);
  return c;
}

test('Chave restrita ao administrador, cache com zero seeds, reprodução por intervalos sem revelar credenciais',async t=>{
  const c=setup(t),owner='f'.repeat(40),secret='b'.repeat(48);
  const server=app({key:secret,native:true},async(u,opts)=>{
    if(typeof u==='string'||u.hostname==='api.torbox.app') return c.request(u,opts);
    if(u.hostname!=='api.knaben.org') throw Error();
    return Response.json({hits:['a','b','c'].map((s,i)=>({hash:s.repeat(40),seeders:[7,0,4][i],
      title:'Sintel 2010 Dublado '+(i===1?'720p':'1080p')}))});
  },{directory:c.directory,owner});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const origin='http://127.0.0.1:'+server.address().port;
  const base=origin+'/'+secret;
  const post=(value,source=origin)=>fetch(base+'/torbox',{method:'POST',
    headers:{origin:source,'content-type':'application/json','X-Ideal-Owner':value},
    body:JSON.stringify({action:'save',key})});
  assert.equal((await post('bad')).status,404);
  assert.equal((await post(owner,'https://other.test')).status,404);
  assert.equal(c.calls.length,0);
  assert.deepEqual(await (await post(owner)).json(),{state:'ready'});
  assert.equal(statSync(join(c.directory,'torbox.local.json')).mode&0o777,0o600);
  const path=base+'/dub/1080/dual/stream/movie/tt1727587.json';
  const result=await (await fetch(path)).json();
  assert.equal(c.calls.includes('createtorrent'),false);
  for(const value of [owner,secret,key]) assert.ok(!JSON.stringify(result).includes(value));
  assert.match(result.streams[0].name,/Dublado.*\n720p.*TorBox/);
  assert.ok(!result.streams[0].infoHash);
  assert.deepEqual(result.streams.filter(x=>x.infoHash).map(x=>x.infoHash[0]),[]);
  const play=()=>fetch(result.streams[0].url,{redirect:'manual',headers:{Range:'bytes=0-3'}});
  const timeouts=[];
  server.on('request',(req,res)=>{
    if(req.url.includes('/play/'))timeouts.push(res.socket.timeout);
  });
  const res=await Promise.all([play(),play()]);
  assert.deepEqual(timeouts,[300000,300000]);
  assert.equal(res[0].status,206);
  assert.equal(res[0].headers.get('location'),null);
  assert.equal(res[0].headers.get('content-range'),'bytes 0-3/1000000');
  assert.equal(Buffer.from(await res[0].arrayBuffer()).toString('hex'),'1a45dfa3');
  assert.equal(c.calls.filter(x=>x==='createtorrent').length,1);
  c.fail='checkcached';
  const paused=await (await fetch(path)).json();
  assert.ok(!paused.streams.some(x=>x.name.includes('TorBox')));
  assert.ok(!paused.streams.some(x=>x.infoHash));
  assert.equal((await play()).status,503);
  const status=await fetch(base+'/torbox');
  assert.equal(status.headers.get('access-control-allow-origin'),null);
  assert.equal((await status.json()).state,'paused');
});

test('Expiração, plano gratuito, persistência, verificação única e renovação',async t=>{
  const c=setup(t);
  c.expiry=new Date(c.now+1000).toISOString();
  assert.equal((await c.box.configure('save',key)).state,'ready');
  c.now+=2000;
  assert.equal((await c.box.cached([hash])).size,0);
  assert.equal(c.box.status().reason,'plan');
  const count=c.calls.length;
  c.box=torBox(c);
  c.expiry=null;c.plan=0;
  await c.box.cached([hash]);
  assert.equal(c.calls.length,count);
  c.now+=31*60000;
  await Promise.all([c.box.cached([hash]),c.box.cached([hash])]);
  assert.equal(c.calls.length,count+1);
  c.plan=2;c.now+=31*60000;
  const both=await Promise.all([c.box.cached([hash]),c.box.cached([hash])]);
  assert.ok(both.every(set=>set.has(hash)));
  assert.equal(c.calls.filter(x=>x==='me').length,4);
  await c.box.configure('remove');
  assert.equal(torBox(c).status().state,'off');
});

test('Erro em HTTP 200, 401, 403, 429 e falha do serviço desligam a integração',async t=>{
  for(const [code,error,reason] of [[200,'ACTIVE_LIMIT','limit'],[401,'BAD_TOKEN','key'],
    [403,'UPGRADE_REQUIRED','plan'],[429,'RATE_LIMITED','limit'],[503,'SERVICE_ERROR','api']]) {
    const c=setup(t);
    Object.assign(c,{code,error,fail:'checkcached',wait:'1800'});
    assert.equal((await c.box.configure('save',key)).reason,reason);
    const count=c.calls.length;
    c.fail='';
    assert.equal((await c.box.cached([hash])).size,0);
    assert.equal(c.calls.length,count);
    if(reason==='limit') {
      c.now+=15*60000;
      await c.box.configure('check');
      assert.equal(c.calls.length,count);
    }
    c.now+=31*60000;
    assert.ok((await c.box.cached([hash])).has(hash));
  }
});

test('Uma perda de cache afeta só o item, seleção de episódio é exata e limite bloqueia novos pedidos',async t=>{
  const c=setup(t);
  await c.box.configure('save',key);
  const link=()=>c.box.ticket(hash,'tt1234567:2:3','https://example.test').split('/').pop();
  c.fail='createtorrent';c.code=404;c.error='DOWNLOAD_NOT_CACHED';
  assert.equal(await c.box.play(link()),null);
  assert.equal(c.box.status().state,'ready');
  c.fail='';c.files=[{id:3,name:'x.S02E01.mkv'},{id:8,name:'x.S02E03.mkv'}];c.file=8;
  assert.ok(await c.box.play(link()));
  c.fail='requestdl';c.error='DAILY_BANDWIDTH_LIMIT_EXCEEDED';c.code=429;
  assert.equal(await c.box.play(link()),null);
  assert.equal(c.box.status().reason,'limit');
  const count=c.calls.length;
  await c.box.cached([hash]);
  assert.equal(c.calls.length,count);
});

test('Ticket rejeita troca de arquivo, fim incorreto, sufixo incorreto e expiração',async t=>{
  const c=setup(t);
  await c.box.configure('save',key);
  const ticket=name=>c.box.ticket(hash,'tt1234567','https://example.test',false,{name}).split('/').pop();
  const ref=ticket('film.mkv');
  assert.equal((await c.box.media(ref,null,'HEAD')).status,200);
  for(const range of ['bytes=0-2','bytes=-4','bytes=4-2','bytes=0-3,6-9'])
    assert.equal(await c.box.media(ref,range,'GET'),null);
  const count=c.calls.length;
  c.now+=7200000;
  assert.equal(await c.box.play(ref),null);
  assert.equal(c.calls.length,count);
  assert.equal(await c.box.play(ticket('other.mkv')),null);
  assert.equal(c.calls.filter(x=>x==='requestdl').length,1);
});

test('O destino oficial permite a sondagem e recusa imitações antes da conexão',async t=>{
  const c=setup(t);
  await c.box.configure('save',key);
  const head=()=>c.box.media(c.box.ticket(hash,'tt1234567','https://example.test').split('/').pop(),null,'HEAD');
  for(const host of ['http://demo.tb-cdn.earth','https://demo.tb-cdn.earth.example.org',
    'https://faketb-cdn.earth','https://demo.tb-cdn.earth:8888','https://api.torbox.app',
    'https://user@demo.tb-cdn.earth','https://demo.tb-cdn.invalid']){
    c.target=host+'/film.mkv';
    assert.equal(await head(),null);
  }
  assert.equal(c.cdnRequests,0);
  c.target='https://demo.tb-cdn.earth/film.mkv';
  assert.equal((await head())?.status,200);
  assert.equal(c.cdnRequests,1);
});

test('Os dois addons compartilham apenas a consulta simultânea e validam cada arquivo',async t=>{
  const c=setup(t);
  await c.box.configure('save',key);
  c.calls.length=0;
  const [movie,episode]=await Promise.all([c.box.inspect([hash],'tt1000000'),c.box.inspect([hash],'tt1000000:2:3')]);
  assert.equal(movie.get(hash).name,'film.mkv');
  assert.equal(episode.size,0);
  assert.deepEqual(c.calls,['checkcached']);
  c.fail='checkcached';
  assert.equal((await c.box.inspect([hash],'tt1000000')).size,0);
  assert.equal(c.box.status().state,'paused');
});

test('Catálogo valida lotes de filmes sem cadastrar itens e não reaproveita a conta pausada',async t=>{
  const c=setup(t);
  await c.box.configure('save',key);
  c.calls.length=0;
  const hashes=[...Array.from({length:24},(_,i)=>String(i+1).padStart(40,'a')),hash];
  const list=()=>c.box.catalogFiles('dub',hashes);
  const both=await Promise.all([list(),list()]);
  assert.ok(both.every(files=>files.size===1&&files.has(hash)));
  assert.equal((await list()).size,1);
  assert.deepEqual(c.calls,['checkcached','checkcached']);
  assert.equal(c.cdnRequests,0);
  c.now+=121000;
  c.fail='checkcached';
  assert.equal((await list()).size,0);
  assert.equal(c.box.status().state,'paused');
  assert.equal((await list()).size,0);
  assert.equal(c.calls.length,3);
});

test('A ficha deduplica antes de consultar 96 candidatos, descarta pacotes inseguros e invalida lotes na pausa',async t=>{
  const c=setup(t);
  const ids=Array.from({length:97},(_,i)=>(i+1).toString(16).padStart(40,'0'));
  const batches=[];
  const request=c.request;
  let interrupt=false,active=0,peak=0;
  c.request=async(u,opts)=>{
    if(!u.pathname.endsWith('checkcached')||u.searchParams.get('list_files')!=='true')return request(u,opts);
    const group=u.searchParams.get('hash').split(',');
    batches.push(group.length);
    peak=Math.max(peak,++active);
    await new Promise(resolve=>setImmediate(resolve));
    active--;
    if(interrupt&&group.includes(ids[25]))return Response.json({success:false,error:'RATE_LIMITED'},{status:429});
    return ok(group.map(h=>({hash:h,files:[{name:'Filme.mkv'},...(h===ids[24]?[{name:'aviso.url'}]:[])]})));
  };
  const box=torBox(c);
  await box.configure('save',key);
  const query=()=>box.inspect(['inválido',ids[0],...ids],'tt1234567');
  const lists=await Promise.all([query(),query()]);
  for(const files of lists){
    assert.equal(files.size,95);
    assert.ok(files.has(ids[95])&&!files.has(ids[24])&&!files.has(ids[96]));
  }
  assert.deepEqual(batches,[24,24,24,24]);
  assert.equal(peak,2);
  interrupt=true;
  assert.equal((await query()).size,0);
  assert.equal(box.status().state,'paused');
  assert.deepEqual(batches,[24,24,24,24,24,24]);
});

test('Diagnóstico local exige administrador e resume o cache sem expor arquivos nem solicitar mídia',async t=>{
  const c=setup(t),owner='f'.repeat(40),secret='b'.repeat(48);
  await c.box.configure('save',key);
  const server=app({key:secret,native:true},async(u,opts)=>{
    if(u.hostname==='api.torbox.app')return c.request(u,opts);
    if(u.hostname!=='api.knaben.org') throw Error();
    return Response.json({hits:['a','b','b'].map(s=>({hash:s.repeat(40),seeders:5,title:'Sintel 2010 Dublado 720p'}))});
  },{directory:c.directory,owner});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const origin='http://127.0.0.1:'+server.address().port;
  const inspect=(token,headers={})=>fetch(origin+'/'+secret+'/torbox',{method:'POST',
    headers:{origin,'content-type':'application/json','X-Ideal-Owner':token,...headers},
    body:JSON.stringify({action:'coverage',id:'tt1727587'})});
  assert.equal((await inspect('wrong')).status,404);
  assert.equal((await inspect(owner,{'x-forwarded-for':'192.0.2.1'})).status,404);
  const data=await (await inspect(owner)).json();
  const total={candidates:2,cached:1,safe:1,matched:1,dual:0,analyzed:0};
  assert.deepEqual(data,{warm:false,total,sources:[{label:'Knaben',...total}]});
  assert.equal((await (await inspect(owner)).json()).warm,true);
  assert.ok(c.calls.every(x=>x==='me'||x==='checkcached'));
  assert.equal(c.cdnRequests,0);
  c.fail='checkcached';
  const failed=await inspect(owner);
  assert.notEqual(failed.status,200);
  assert.equal((await failed.json()).total,undefined);
});

test('Uma falha de arquivo não esconde os demais episódios do pacote nem bloqueia para sempre',async t=>{
  const c=setup(t),request=c.request;
  const files=[1,2].map(i=>({id:i,name:'Jardim.S01E0'+i+'.mkv'}));
  const box=torBox({...c,request:(u,o)=>u.pathname?.endsWith('checkcached')?ok([{hash,files}]):request(u,o)});
  await box.configure('save',key);
  const id='tt1234567:1:1';
  const ref=box.ticket(hash,id,'https://example.test',true,files[0]).split('/').pop();
  c.files=[files[1]];
  assert.equal(await box.play(ref),null);
  assert.equal((await box.inspect([hash],id)).size,0);
  assert.equal((await box.inspect([hash],'tt1234567:1:2')).get(hash).id,2);
  c.now+=120001;
  assert.equal((await box.inspect([hash],id)).get(hash).id,1);
});

test('A ficha espera uma vaga quando quatro consultas estão em andamento',async t=>{
  const c=setup(t);
  await c.box.configure('save',key);
  const files=await Promise.all(['1','2','3','4','b','b'].map(x=>c.box.inspect([x.repeat(40)],'tt1234567')));
  assert.deepEqual(files.map(x=>x.size),[0,0,0,0,1,1]);
  assert.equal(c.calls.filter(x=>x==='checkcached').length,6);
});

test('O proxy isola atalhos pequenos e pede exclusivamente o ID do vídeo',async t=>{
  const c=setup(t),request=c.request;
  const video={id:2,name:'film.mkv'},side={id:1,name:'site.url',size:152};
  c.files=[{id:0,name:'ACESSE O OFICIAL – Portal.SE.mp4',size:2400740},video,side];c.file=2;
  const box=torBox({...c,request:async(u,opts)=>u.pathname?.endsWith('checkcached')&&
    u.searchParams.get('list_files')==='true'?ok([{hash,files:c.files}]):request(u,opts)});
  await box.configure('save',key);
  const inspect=()=>box.inspect([hash],'tt1234567');
  const selected=(await inspect()).get(hash);
  assert.equal(selected.id,2);
  const url=box.ticket(hash,'tt1234567','https://example.test',false,selected);
  assert.ok(await box.play(url.split('/').pop()));
  for(const change of [{id:2},{size:4097},{name:'evil.exe.url'},{name:'film.mkv.url'},{name:'../site.url'}]){
    c.files=[video,{...side,...change}];
    assert.equal((await inspect()).size,0);
  }
});

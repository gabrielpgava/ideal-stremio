import {test} from 'node:test';
import assert from 'node:assert/strict';
import {popularService,catalogWalk} from '../src/popular.mjs';
import {catalogCache} from '../src/catalog-cache.mjs';
import {mkdtempSync,rmSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {nativeResolver} from '../src/native.mjs';

test('Populares alterna filme e episódios lançados, sem histórico, cadastro ou ticket antecipado',async t=>{
  const timers=new Map();
  t.mock.method(globalThis,'setTimeout',(run,delay)=>{
    const timer={unref:()=>timer};
    timers.set(timer,{run,delay});
    return timer;
  });
  t.mock.method(globalThis,'clearTimeout',timer=>timers.delete(timer));
  async function step(delay){
    assert.equal(timers.size,1);
    const [[timer,job]]=timers;
    assert.ok(Math.abs(job.delay-delay)<1000);
    timers.delete(timer);
    await job.run();
  }
  const movie='tt1234567',series='tt7654321',hash='b'.repeat(40);
  let offline=false;
  const request=async(u,opts)=>{
    assert.equal(opts.headers.authorization,undefined);
    if(u.hostname==='cinemeta-catalogs.strem.io'){
      if(offline)throw Error('offline');
      const type=u.pathname.split('/')[3];
      const id=type==='movie'?movie:series;
      return Response.json({metas:[{type,id},{type,id},{type,id:'https://invalid.test/'},
        {type,id:'tt1111111',released:'2999-01-01'}]});
    }
    if(u.pathname==='/lookup/shows')return new Response(null,{status:301,headers:{location:'https://api.tvmaze.com/shows/7'}});
    if(u.pathname==='/shows/7')return Response.json({id:7,externals:{imdb:series},_embedded:{
      episodes:[1,2,3].map(number=>({type:'regular',number,season:1,airstamp:number===3?'2999-01-01':'2020-01-01'}))}});
    throw Error('inesperado');
  };
  const lookups=[],chapters=[],logs=[];
  const prepare=async(type,id)=>{
    lookups.push([type,id]);
    return [{label:'Índice',streams:[{infoHash:hash,title:'Jardim 2025 1080p Dublado'}]}];
  };
  const job=popularService(request,prepare,id=>chapters.push(id),s=>logs.push(s));
  job.start();
  await step(5000);await step(20000);await step(20000);
  assert.deepEqual(lookups,[['movie',movie],['series',series+':1:2'],['series',series+':1:1']]);
  assert.deepEqual(chapters,[series+':1:2',series+':1:1']);
  let queries=0,tickets=0,checks=0;
  const open=available=>nativeResolver(async()=>{queries++;throw Error('offline')},{
    inspect:async()=>{checks++;return available?new Map([[hash,{name:'Jardim 2025 1080p.mkv'}]]):new Map();},
    ticket:()=>{tickets++;return 'https://example.test/play/test';}
  },null,job.read)('movie',movie,{mode:'dub',ceiling:1080});
  assert.equal((await open(true)).length,1);
  assert.deepEqual(await open(false),[]);
  assert.deepEqual([queries,checks,tickets],[0,2,1]);
  offline=true;
  await step(1200000);
  assert.ok(job.read('movie/'+movie));
  assert.doesNotMatch(logs.join(' '),/tt\d|https:/);
  job.stop();
  assert.equal(timers.size,0);
});

function temporary(t){
  const dir=mkdtempSync(join(tmpdir(),'ideal-catalog-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test('Retoma a página, atravessa séries longas e preserva todos os episódios lançados',async t=>{
  const dir=temporary(t),disk=catalogCache(dir),pages=[],visited=[];
  const request=async u=>{
    if(u.hostname==='cinemeta-catalogs.strem.io'){
      const type=u.pathname.split('/')[3],skip=Number(u.pathname.match(/skip=(\d+)/)?.[1]??0);
      pages.push([type,skip]);
      const count=type==='movie'?13:6;
      return Response.json({metas:Array.from({length:Math.min(4,count-skip)},(_,i)=>({
        type,id:'tt'+(1000000+skip+i)
      }))});
    }
    if(u.pathname==='/lookup/shows')return new Response(null,{status:301,headers:{
      location:'https://api.tvmaze.com/shows/'+u.searchParams.get('imdb').slice(2)}});
    const id=+u.pathname.split('/').pop();
    const episodes=Array.from({length:id===1000000?35:2},(_,i)=>({
      type:'regular',season:1,number:i+1,airstamp:'2020-01-01'}));
    episodes.push({type:'regular',season:2,number:1,airstamp:'2999-01-01'});
    return Response.json({id,externals:{imdb:'tt'+id},_embedded:{episodes}});
  };
  let step=catalogWalk(request,disk,()=>{});
  const visit=async id=>{visited.push(id);return true;};
  for(let i=0;i<90;i++){
    if(i===10)step=catalogWalk(request,catalogCache(dir),()=>{});
    await step(visit);
  }
  assert.equal(visited.length,13+35+5*2);
  assert.equal(new Set(visited).size,visited.length);
  assert.ok(visited.includes('tt1000012')&&visited.includes('tt1000005:1:2'));
  assert.ok(visited.includes('tt1000000:1:28')&&!visited.includes('tt1000000:2:1'));
  assert.deepEqual(pages.filter(p=>p[0]==='movie').map(p=>p[1]),[0,4,8,12,13]);
  assert.equal(disk.load().processed,visited.length);
  assert.equal(statSync(join(dir,'catalog-v1/progress.json')).mode&0o777,0o600);
});

test('Erros isolados não travam a fila e uma ficha ocupada continua pendente',async t=>{
  const disk=catalogCache(temporary(t)),done=[];
  const request=async u=>{
    if(u.hostname==='api.tvmaze.com')throw Error('offline');
    const type=u.pathname.split('/')[3];
    return Response.json({hasMore:false,metas:[{type,id:'tt1111111'},{type,id:'tt2222222'}]});
  };
  const step=catalogWalk(request,disk,()=>{});
  await step(async()=>false);
  for(let i=0;i<15;i++)await step(async id=>{
    if(id==='tt1111111')throw Error('offline');
    done.push(id);return true;
  });
  assert.deepEqual(done,['tt2222222']);
  assert.equal(disk.load().series.pending.length,0);
});

test('Índice comprimido sobrevive ao reinício e não pula a conferência do arquivo',async t=>{
  const dir=temporary(t),id='tt1234567:2:3',key='series/'+id,hash='c'.repeat(40);
  catalogCache(dir).store(key,[{label:'Índice',streams:[{infoHash:hash,title:'Jardim S02E03 1080p Dublado'}]}]);
  const disk=catalogCache(dir);
  assert.equal(disk.read('series/tt1234567:2:4'),undefined);
  assert.equal(disk.read('../privado'),undefined);
  const checks=[];
  const open=async valid=>nativeResolver(async()=>{throw Error('offline')},{
    inspect:async hashes=>{checks.push(hashes);return valid?new Map([[hash,{name:'Jardim.S02E03.mkv'}]]):new Map();},
    ticket:()=> 'https://example.test/play/opaque'
  },null,disk.read)('series',id,{mode:'dub',ceiling:1080});
  assert.equal((await open(true)).length,1);
  assert.deepEqual(await open(false),[]);
  assert.deepEqual(checks,[[hash],[hash]]);
});

test('Calendário grande é dividido por temporada e exclui extras, episódios futuros e temporada errada',async t=>{
  const disk=catalogCache(temporary(t)),visited=[],imdb='tt1234567';
  const request=async u=>{
    if(u.hostname==='cinemeta-catalogs.strem.io')return Response.json({hasMore:false,metas:[{type:'series',id:imdb}]});
    if(u.pathname==='/lookup/shows')return new Response(null,{status:301,headers:{location:'https://api.tvmaze.com/shows/99'}});
    if(u.searchParams.get('embed')==='episodes')return new Response('x'.repeat(1600001));
    if(u.searchParams.get('embed')==='seasons')return Response.json({id:99,externals:{imdb},
      _embedded:{seasons:[{id:10,number:1},{id:20,number:2}]}});
    const season=+u.pathname.split('/')[2]/10;
    const ep={number:1,season,airstamp:'2021-01-01',type:'regular'};
    return Response.json([ep,{...ep,number:2,type:'special'},{...ep,number:3,airstamp:'2999-01-01'},{...ep,season:3}]);
  };
  for(let i=0;i<4;i++)await catalogWalk(request,disk,()=>{})(async id=>{visited.push(id);return true;});
  assert.deepEqual(visited,[imdb+':2:1',imdb+':1:1']);
});

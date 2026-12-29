import {test} from 'node:test';
import assert from 'node:assert/strict';
import {popularService} from '../src/popular.mjs';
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

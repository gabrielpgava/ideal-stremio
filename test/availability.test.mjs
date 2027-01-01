import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nativeResolver,feature} from '../src/native.mjs';
import {trackStore} from '../src/audio.mjs';
import {shelves} from '../src/shelves.mjs';
import {episodeFile} from '../src/episodes.mjs';

const options={mode:'dub',ceiling:1080,allowDual:true,origin:'https://example.test'};
const hash='a'.repeat(40);

test('A prateleira da VPS exclui arquivos ausentes, inseguros, incompatíveis ou sem dublagem',async()=>{
  const store=trackStore();
  const rows=['Sol','Lua','Mar','Nuvem','Terra'].map((name,i)=>({
    name:name+' 2025 Dublado 1080p',imdb:'tt100000'+i,info_hash:String(i+1).repeat(40),category:201,seeders:7
  }));
  const files=new Map();
  for(const [i,items] of [[0,['sol.mkv']],[1,['lua.mkv','link.url']],[2,['mar.mkv']],[3,['nuvem.2160p.mkv']]]){
    const file=episodeFile(items.map(name=>({name})),rows[i].imdb);
    if(file)files.set(rows[i].info_hash,file);
  }
  store.store(rows[2].info_hash,rows[2].imdb,{audio:['en'],subtitles:[]});
  const shelf=shelves(async()=>Response.json(rows),feature,{catalogFiles:async()=>files,annotate:store.annotate});
  assert.deepEqual((await shelf.list('dub',options)).map(m=>m.name),['Sol','Sintel']);
  assert.deepEqual((await shelf.list('dub',{...options,search:'sol'})).map(m=>m.name),['Sol']);
  files.clear();
  assert.deepEqual((await shelf.list('dub',options)).map(m=>m.name),['Sintel']);
});

function resolver(popular) {
  const state={queries:[],lookups:[],tickets:0,inspections:0,active:true};
  const request=async u=>{
    if(u.hostname==='v3.sg.media-imdb.com'){
      const id=u.pathname.split('/').pop().split('.')[0];
      state.lookups.push(id);
      if(state.wait)await state.wait;
      return Response.json({d:[{id,l:'Garden',y:2025}]});
    }
    if(u.hostname==='query.wikidata.org')return Response.json({results:{bindings:[{name:{value:'Jardim'}}]}});
    if(u.hostname==='apibay.org'){
      const q=u.searchParams.get('q');
      state.queries.push(q);
      return Response.json(!state.empty&&q==='Jardim Legendado'?[{name:'Jardim 2025 Legendado 1080p',
        info_hash:hash,category:201,imdb:'0',seeders:5}]:[]);
    }
    throw Error('offline');
  };
  state.resolve=nativeResolver(request,{
    status:()=>({state:state.active?'ready':'paused'}),
    inspect:async ids=>{state.inspections++;return state.active&&ids.includes(hash)?new Map([[hash,{name:'Jardim.2025.mkv'}]]):new Map()},
    ticket:()=>options.origin+'/play/'+(++state.tickets)
  },null,popular);
  return state;
}

test('Antecipa somente metadados, com o próximo episódio antes da busca e da Home',async()=>{
  const s=resolver();
  const warm=s.resolve.warm(['tt1000001','tt1000002'],0);
  await s.resolve.warm(['tt1000003','tt1000002'],1);
  await s.resolve.warm(['tt1000004:2:3'],2);
  await warm;
  assert.deepEqual(s.lookups,['tt1000001','tt1000004','tt1000002','tt1000003']);
  assert.equal(s.tickets+s.inspections,0);
  const list=await s.resolve('movie','tt1000001',{...options,mode:'leg'});
  assert.equal(list.length,1);
  assert.equal(s.lookups.length,4);
  assert.ok(s.queries.includes('Jardim Legendado'));
  s.active=false;
  assert.deepEqual(await s.resolve('movie','tt1000001',{...options,mode:'leg'}),[]);
  assert.equal(s.tickets,1);
  await s.resolve.warm(['tt1000005'],0);
  assert.equal(s.lookups.length,4);
});

test('Reutiliza o índice durante a renovação, revalida o cache e tenta de novo após resposta vazia',async t=>{
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const s=resolver();
  const get=(mode='leg')=>s.resolve('movie','tt1000001',{...options,mode});
  assert.equal((await get()).length,1);
  now+=600001;
  let release;
  s.wait=new Promise(r=>{release=r});
  const [a,b]=await Promise.all([get(),get()]);
  assert.equal(s.lookups.length,2);
  assert.notEqual(a[0].url,b[0].url);
  assert.equal(s.inspections,3);
  release();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(await get('dub'),[]);
  now+=30001;
  assert.deepEqual(await get('dub'),[]);
  assert.equal(s.lookups.length,3);
});

test('As fileiras usam o índice público com validação por arquivo e por episódio',async()=>{
  const meta={id:'tt1000001',name:'Jardim'};
  const box={status:()=>({state:'ready'}),annotate:trackStore().annotate,
    catalogFiles:async(k,ids,episodes)=>{
      assert.deepEqual(ids,[hash]);
      assert.equal(episodes.get(hash),meta.id+(k.startsWith('series')?':1:1':''));
      return new Map([[hash,{name:'Jardim.1080p.mkv',size:2048}]]);
    }};
  const shelf=shelves(async()=>Response.json([]),feature,box,async()=>[meta],key=>{
    assert.ok(['movie/'+meta.id,'series/'+meta.id+':1:1'].includes(key));
    return {batches:[{streams:[{title:'Jardim Dublado 1080p',infoHash:hash}]}]};
  });
  for(const catalog of ['ready','series','open']){
    const [first]=await shelf.list('dub',{...options,catalog});
    assert.match(first.description,/Dublado \(provável\).*TorBox/);
    if(catalog==='series')assert.match(first.description,/T1 E1/);
  }
  assert.deepEqual(await shelf.list('dub',{...options,catalog:'ready',maxGB:0.0000001}),[]);
});

test('A primeira abertura recupera uma ficha antiga sem arquivo disponível',async()=>{
  const old={title:'Jardim 2025 Legendado 1080p',infoHash:'b'.repeat(40)};
  const s=resolver(()=>({batches:[{streams:[old]}],until:0,valid:Date.now()+60000}));
  const get=()=>s.resolve('movie','tt1000001',{...options,mode:'leg'});
  const results=await Promise.all([get(),get()]);
  assert.deepEqual(results.map(x=>x.length),[1,1]);
  assert.equal(s.lookups.length,1);
});

test('A primeira abertura refaz uma pré-carga vazia sem esperar o prazo do cache',async()=>{
  const s=resolver();
  s.empty=true;
  await s.resolve.warm(['tt1000001'],1);
  s.empty=false;
  const streams=await s.resolve('movie','tt1000001',{...options,mode:'leg'});
  assert.equal(streams.length,1);
  assert.equal(s.lookups.length,2);
});

test('Filme e episódio consultam o índice brasileiro enquanto o título está pendente',async()=>{
  for(const id of ['tt1000001','tt1000002:2:3']){
    let release;
    const wait=new Promise(resolve=>{release=resolve});
    const calls=[];
    const resolve=nativeResolver(async u=>{
      if(u.hostname==='torrent-indexer.darklyn.org')calls.push(u.searchParams.get('q'));
      if(u.hostname==='v3.sg.media-imdb.com')await wait;
      throw Error('offline');
    },{inspect:async()=>new Map()});
    const work=resolve(id.includes(':')?'series':'movie',id,options);
    await new Promise(r=>setImmediate(r));
    assert.deepEqual(calls,[id.split(':')[0]]);
    release();
    await assert.rejects(work,/offline/);
  }
});

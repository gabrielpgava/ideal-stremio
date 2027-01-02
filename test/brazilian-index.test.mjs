import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nativeResolver} from '../src/native.mjs';
import {episodeFile} from '../src/episodes.mjs';
import {trackStore} from '../src/audio.mjs';

const imdb='tt1000000',id=imdb+':2:3',hash='2'.repeat(40);
const row={imdb:'https://www.imdb.com/pt/title/'+imdb+'/',year:'2026',
  title:'Jardim.Azul.S02E03.1080p.WEB-DL.DUAL.5.1 brazilian eng',
  audio:['Português','Inglês'],info_hash:hash,seed_count:0,
  details:'https://invalid.test/details',magnet_link:'magnet:invalid'};
const prefs={mode:'todos',ceiling:1080,origin:'https://example.test'};
const file={name:'Jardim.Azul.S02E03.1080p.DUAL.mkv',size:1073741824};
function setup(rows,files=[file],html,dualHtml,alias='Jardim Azul') {
  const store=trackStore();
  const state={calls:[],ids:[],tickets:[],store,files};
  const req=async(u,options)=>{
    if(u.hostname==='v3.sg.media-imdb.com')return Response.json({d:[{id:imdb,l:'Blue Garden',y:2025}]});
    if(u.hostname==='query.wikidata.org')return Response.json({results:{bindings:[{name:{value:alias,'xml:lang':'pt-br'},lang:{value:'en'}}]}});
    if(html&&u.hostname==='bitsearch.eu'&&u.searchParams.get('q')==='Blue Garden S02E03')
      return new Response(html);
    if(dualHtml&&u.hostname==='bitsearch.eu'&&u.searchParams.get('q')==='Blue Garden S02E03 DUAL')
      return new Response(dualHtml);
    if(u.hostname==='torrent-indexer.darklyn.org'){
      state.calls.push([String(u),options.redirect,options.headers.authorization]);
      return Response.json({results:rows,count:rows.length});
    }
    throw Error('indisponível');
  };
  const box={annotate:store.annotate,inspect:async(ids,key)=>{
    state.ids=ids;
    const selected=episodeFile(state.files,key);
    return selected?new Map(ids.map(h=>[h,selected])):new Map();
  },ticket:(h,key,origin)=>{state.tickets.push([h,key]);return origin+'/play/opaque'}};
  state.resolve=nativeResolver(req,box);
  return state;
}

test('O índice brasileiro fornece apenas metadados e respeita o arquivo exato, o áudio e os filtros',async()=>{
  const s=setup([row,{...row,info_hash:'a'.repeat(40),title:row.title.replace('E03','E02')}]);
  const [card]=await s.resolve('series',id,prefs);
  assert.deepEqual(s.calls,[['https://torrent-indexer.darklyn.org/search?q='+imdb+'&limit=100','error',undefined]]);
  assert.deepEqual(s.tickets,[[hash,id]]);
  assert.equal(card.name,'Ideal • 🇧🇷 Dublado (provável)\n1080p • ⚡ TorBox');
  assert.match(card.description,/T2 E3/);
  assert.doesNotMatch(JSON.stringify(card),/invalid|magnet|infoHash|\.darklyn/);
  for(const change of [{allowDual:false},{ceiling:720},{mode:'leg'}])
    assert.deepEqual(await s.resolve('series',id,{...prefs,...change}),[]);
  s.store.store(hash,id,{audio:['en'],subtitles:[]});
  assert.deepEqual(await s.resolve('series',id,{...prefs,mode:'dub'}),[]);
  s.store.store(hash,id,{audio:['pt-BR','en'],subtitles:['pt-BR']});
  const [checked]=await s.resolve('series',id,prefs);
  assert.equal(checked.name,'Ideal • 🇧🇷 Dublado\n1080p • ⚡ TorBox');
  assert.equal(s.calls.length,1);
});

test('Índice brasileiro rejeita identidade, língua e arquivos duvidosos',async()=>{
  const bad=[{imdb:'tt1000001'},{imdb:'https://invalid.test/title/'+imdb+'/'},{imdb:''},
    {title:row.title.replace('03','03-04')},{title:'Outra série S02E03 Dublado'},
    {title:row.title.replace('brazilian','')},{title:row.title.replace('DUAL','Subs')},
    {title:row.title+'.exe'},{audio:['Inglês']},{info_hash:'0'.repeat(40)},
    {files:[{path:'arquivo.exe'}]}, {title:'[UNSAFE] '+row.title}];
  const s=setup(bad.map(change=>({...row,...change})));
  assert.deepEqual(await s.resolve('series',id,prefs),[]);
  assert.deepEqual(s.ids,[]);
  for(const files of [[],[file,{name:'teste.exe'}],[file,{name:'site.url',mimetype:'application/x-mswinurl'}],[{name:'Jardim.S02E04.mkv'}],[file,file]]){
    const x=setup([row],files);
    assert.deepEqual(await x.resolve('series',id,prefs),[]);
    assert.deepEqual(x.tickets,[]);
  }
});

test('Filme exige ano e título corretos mesmo com o código IMDb exato',async()=>{
  const movie={...row,title:'Jardim Azul 2025 1080p Dual Audio brazilian eng',year:'2025',imdb};
  const s=setup([movie,{...movie,year:'2024',info_hash:'b'.repeat(40)},
    {...movie,title:'Jardim Azul 2 2025 Dublado',info_hash:'c'.repeat(40)}],[{name:'Jardim Azul 2025.mkv'}]);
  const list=await s.resolve('movie',imdb,prefs);
  assert.deepEqual(s.ids,[hash]);
  assert.equal(list.length,1);
  assert.match(list[0].name,/Dublado \(provável\)/);
  s.store.store(hash,imdb,{audio:['en','pt-BR'],subtitles:['pt']});
  for(const mode of ['dub','leg']){
    const result=await s.resolve('movie',imdb,{...prefs,mode});
    assert.equal(result.length,1);
    assert.match(result[0].name,mode==='leg'?/Legendado/:/Dublado/);
    assert.doesNotMatch(result[0].description,/fonte|provável/);
  }
});

const html=(h,title='Blue Garden S02E03 1080p DUAL')=>`<div class="torrent-result-card bg">
    <a data-listed-torrent="1"> www.UIndex.org - ${title} </a>
    <span data-swarm-field="seeders">42</span>
    <a href="magnet:?xt&#x3D;urn:btih:${h}&amp;dn=x">link</a></div>`;

test('A busca DUAL recupera uma edição omitida, sem duplicar a anterior nem presumir o idioma',async()=>{
  const alt='b'.repeat(40);
  const s=setup([], [file],html(hash),html(hash)+html(alt,'Blue Garden S02E03 2160p DUAL')+
    html('c'.repeat(40),'Blue Garden S02E04 2160p DUAL'));
  const get=ceiling=>s.resolve('series',id,{...prefs,ceiling,mode:'dub'});
  assert.deepEqual(await get(2160),[]);
  assert.deepEqual(s.ids,[hash,alt]);
  s.store.store(alt,id,{audio:['en','pt-BR'],subtitles:['pt-BR']});
  assert.deepEqual(await get(1080),[]);
  const list=await get(2160);
  assert.equal(list.length,1);
  assert.match(list[0].name,/Dublado\n4K/);
  assert.deepEqual(s.tickets,[[alt,id]]);
});

test('O dual-audio exige o título no arquivo e só entra em Dublado após a leitura da faixa',async()=>{
  const alt='a'.repeat(40);
  const bad=html(hash,'Blue Garden S02E03-E04 Dual')+html(hash,'Outro S02E03 Dual')+
    html(hash,'Blue Garden S02E03 DUAL.exe')+html(hash+'a');
  const s=setup([], [file],bad+html(alt));
  const [unknown]=await s.resolve('series',id,prefs);
  assert.deepEqual(s.ids,[alt]);
  assert.match(unknown.name,/Dual-audio provável/);
  assert.deepEqual(await s.resolve('series',id,{...prefs,mode:'dub'}),[]);
  s.store.store(alt,id,{audio:['en','pt-BR'],subtitles:[]});
  const [br]=await s.resolve('series',id,{...prefs,mode:'dub'});
  assert.equal(br.name,'Ideal • 🇧🇷 Dublado\n1080p • ⚡ TorBox');
  assert.doesNotMatch(JSON.stringify(br),/magnet|infoHash|bitsearch/i);
  s.files=[{name:'Outra Serie S02E03.mkv'}];
  assert.deepEqual(await s.resolve('series',id,prefs),[]);
  const indexed={...row,title:'www.UIndex.org   -  '+row.title,files:[{path:file.name,size:'3.1 GB'}]};
  const both=setup([indexed],[file],html(hash)+html(alt));
  both.store.store(alt,id,{audio:['en'],subtitles:[]});
  const list=await both.resolve('series',id,prefs);
  assert.deepEqual(list.map(x=>x.name.split('\n')[0]),['Ideal • 🇧🇷 Dublado (provável)','Ideal • 🔊 Inglês']);
  assert.deepEqual(both.tickets,[[hash,id],[alt,id]]);
});

test('O mesmo episódio oferece as duas escolhas sem duplicar o arquivo em cada addon',async()=>{
  const s=setup([row,row]);
  const get=mode=>s.resolve('series',id,{...prefs,mode});
  s.store.store(hash,id,{audio:['pt-BR','en-us'],subtitles:['pt-BR']});
  const [dub,leg]=await Promise.all([get('dub'),get('leg')]);
  assert.equal(dub.length,1);
  assert.equal(leg.length,1);
  assert.deepEqual(s.tickets,[[hash,id],[hash,id]]);
  assert.equal(s.calls.length,1);
  assert.equal(dub[0].description,'🎬 T2 E3 · 💾 1,00 GB\n🔊 Selecione o áudio em português do Brasil');
  assert.equal(leg[0].description,'🎬 T2 E3 · 💾 1,00 GB\n🔊 Selecione inglês e legenda em português');
  for(const [mode,list,name] of [['dub',dub,'🇧🇷 Dublado'],['leg',leg,'🌎 Legendado']]){
    assert.equal(list[0].name,'Ideal • '+name+'\n1080p • ⚡ TorBox');
    assert.equal(list[0].behaviorHints.bingeGroup,'ideal-'+mode+'-1080-dual-torbox');
    for(const change of [{allowDual:false},{ceiling:720}])
      assert.deepEqual(await s.resolve('series',id,{...prefs,mode,...change}),[]);
  }
  assert.equal((await get('todos')).length,1);
  for(const [other,subtitles] of [['en',[]],['en',['es']],['und',['pt']],['pt-PT',['pt']],['it',['pt-BR']]]){
    s.store.store(hash,id,{audio:['pt-BR',other],subtitles});
    assert.deepEqual(await get('leg'),[]);
    assert.equal((await get('dub')).length,1);
  }
  s.files=[file,{name:'aviso.url'}];
  for(const mode of ['dub','leg'])assert.deepEqual(await get(mode),[]);
});

test('Busca por nome brasileiro e original verifica o título do arquivo e não repassa links do índice',async()=>{
  const calls=[],tickets=[],store=trackStore(),alt='5'.repeat(40),foreign='6'.repeat(40);
  const file={name:'Jardim.Azul.2025.1080p.Dual.mkv'};
  const req=async(u,opts)=>{
    assert.equal(opts.redirect,'error');
    assert.equal(opts.headers.authorization,undefined);
    if(u.hostname==='v3.sg.media-imdb.com')return Response.json({d:[{id:imdb,l:'Blue Garden',y:2025}]});
    if(u.hostname==='query.wikidata.org')return Response.json({results:{bindings:[{name:{value:'Jardim Azul'},lang:{value:'en'}}]}});
    if(u.hostname==='torrent-indexer.darklyn.org'){
      if(u.pathname==='/search')return Response.json({results:[]});
      calls.push(u.pathname,u.searchParams.get('imdb'),u.searchParams.get('q'));
      return Response.json({results:[{...row,imdb,year:'2025',title:'Jardim Azul 2025 Dublado'}]});
    }
    if(u.hostname!=='torrents-csv.com')throw Error('sem conexão');
    const q=u.searchParams.get('q');
    calls.push(q);
    const entry={infohash:q.startsWith('Blue')?foreign:alt,name:q+' Dual 1080p',seeders:7,url:'https://invalid.test'};
    return Response.json({torrents:[entry,entry,
      {...entry,name:'Jardim Azul 2 2025 Dublado',infohash:'7'.repeat(40)},
      {...entry,name:'Jardim Azul 2008 Dual',infohash:'8'.repeat(40)},
      {...entry,name:q+' Dual.exe',infohash:'9'.repeat(40)}]});
  };
  const box={inspect:async ids=>{assert.deepEqual(new Set(ids),new Set([hash,alt,foreign]));
    return new Map([[hash,file],[alt,file],[foreign,{name:'Jardim Azul 2 2025 1080p.mkv'}]])},
    annotate:store.annotate,ticket:h=>{tickets.push(h);return 'https://example.test/play/opaque'}};
  const resolve=nativeResolver(req,box);
  const list=()=>resolve('movie',imdb,{...prefs,mode:'dub'});
  assert.equal((await list()).length,1);
  assert.deepEqual(tickets,[hash]);
  assert.deepEqual(calls.sort(),['/indexers/torrent-dos-filmes',imdb,'Jardim Azul','Blue Garden 2025','Jardim Azul 2025'].sort());
  store.store(alt,imdb,{audio:['en','pt-BR'],subtitles:['pt-BR']});
  const choices=await list();
  assert.equal(choices.length,2);
  assert.doesNotMatch(JSON.stringify(choices),/invalid|infoHash|magnet/);
  assert.deepEqual(tickets,[hash,alt,hash]);
});

test('Um limite de índice pausa apenas a origem atingida e respeita Retry-After',async t=>{
  const {get}=await import('../src/indexes.mjs');
  let now=100000,n=0;
  t.mock.method(Date,'now',()=>now);
  const req=async()=>++n===1?new Response('',{status:429,headers:{'retry-after':'120'}}):Response.json([]);
  await assert.rejects(get(req,'https://a.test/search'));
  await get(req,'https://b.test/search');
  now+=61000;
  await assert.rejects(get(req,'https://a.test/other'));
  assert.equal(n,2);
  now+=60000;
  await get(req,'https://a.test/search');
  assert.equal(n,3);
});

test('Filme com título curto e áudio brasileiro anunciado sem Dual permanece provável',async()=>{
  const movie={...row,title:'O Jardim Azul 2025 1080p (brazilian, eng)',year:'2025'};
  const s=setup([movie],[{name:'O.Jardim.Azul.2025.mkv'}],null,null,'O Jardim Azul: Uma História');
  const get=()=>s.resolve('movie',imdb,{...prefs,mode:'dub'});
  assert.match((await get())[0].name,/Dublado \(provável\)/);
  s.store.store(hash,imdb,{audio:['en'],subtitles:['pt']});
  assert.deepEqual(await get(),[]);
});

test('Pacote brasileiro com intervalo exige o episódio exato no índice e no TorBox',async()=>{
  const files=[{path:file.name},{path:'SITE.url',size:'152 B'}];
  const release={...row,title:row.title.replace('03','02-03'),files};
  const s=setup([release]);
  const get=()=>s.resolve('series',id,{...prefs,mode:'dub'});
  assert.match((await get())[0].name,/Dublado/);
  s.files=[{name:file.name.replace('03','02')}];
  assert.deepEqual(await get(),[]);
  for(const path of ['Outra.S02E03.mkv','Jardim.Azul.S02E02.mkv'])
    assert.deepEqual(await setup([{...release,files:[{path}]}]).resolve('series',id,prefs),[]);
});

test('Nome local da edição exige IMDb, ano, anúncio e arquivo compatíveis sem tradução no catálogo',async()=>{
  const movie={...row,imdb,year:'2025',original_title:'O Jardim Torrent (2025) Dual Áudio',
    title:'O.Jardim.2025.1080p.DUAL (brazilian, eng)'};
  const video={name:'O.Jardim.2025.1080p.DUAL.mkv'};
  const get=(change={},f=video)=>setup([{...movie,...change}],[f],null,null,'Blue Garden').resolve('movie',imdb,prefs);
  assert.equal((await get()).length,1);
  assert.equal((await get({original_title:'O Jardim (brazilian, eng)'})).length,1);
  for(const change of [{original_title:'Outra História (2025)'},{original_title:'O Jardim (2024)'},
    {year:'2024'},{imdb:'tt9999999'},{title:'O Jardim 2 2025 1080p Dublado'}])
    assert.deepEqual(await get(change),[]);
  assert.deepEqual(await get({},{name:'Outro.2025.1080p.mkv'}),[]);
});

test('Nome brasileiro de temporada só recupera o episódio solicitado',async()=>{
  const pack={...row,original_title:'Jardim Azul 2ª Temporada Torrent (2026)',title:row.title.replace('E03','E02-03'),
    files:[{path:file.name}]};
  const get=(change={},f=file)=>setup([{...pack,...change}],[f],null,null,'Blue Garden').resolve('series',id,prefs);
  assert.equal((await get()).length,1);
  assert.deepEqual(await get({original_title:'Jardim Azul 1ª Temporada (2025)'}),[]);
  assert.deepEqual(await get({},{name:'Outro.S02E03.mkv'}),[]);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classify,selectStreams} from '../src/filter.mjs';
import {trackStore} from '../src/audio.mjs';
import {nativeResolver} from '../src/native.mjs';
import {withChapters} from '../src/segments.mjs';

const prefs={mode:'todos',ceiling:2160};
const id='tt1000000:2:3';
const hash='a'.repeat(40);
const entry={title:'Jardim S02E03 1080p',infoHash:hash,_unverified:true,_original:'en'};
const streams=(items,store=trackStore(),options={})=>selectStreams(
  store.annotate([{label:'Knaben BR',streams:items}],id),
  {...prefs,episodes:true,cached:new Set(items.map(x=>x.infoHash)),playback:()=> 'https://example.test/play/1',...options});

test('Uma pista de idioma nunca é tratada como faixa verificada',async()=>{
  let langs=['en'];
  const lookup=()=>nativeResolver(async u=>{
    if(u.hostname==='v3.sg.media-imdb.com')return Response.json({d:[{id:'tt1000000',l:'Garden',y:2020}]});
    if(u.hostname==='query.wikidata.org')return Response.json({results:{bindings:langs.map(value=>({lang:{value}}))}});
    if(u.hostname==='api.knaben.org')return Response.json({hits:[{title:'Garden S02E03 1080p',hash,seeders:8}]});
    throw Error('indisponível');
  },{inspect:async()=>new Map([[hash,{name:'Garden.S02E03.mkv',size:1073741824}]]),ticket:()=> 'https://example.test/play/1'});
  const get=lookup();
  const [card]=await get('series',id,prefs);
  assert.match(card.name,/Inglês provável/);
  assert.equal(card.description,'🎬 T2 E3 · 💾 1,00 GB');
  assert.doesNotMatch(card.description,/fonte|seed|Knaben|P2P|Dual|Faixas/);
  assert.ok(!card.title&&!card.infoHash&&!card.behaviorHints.bingeGroup);
  for(const mode of ['leg','dub'])assert.deepEqual(await get('series',id,{...prefs,mode}),[]);
  langs=['ja','en'];
  assert.match((await lookup()('series',id,prefs))[0].name,/Confira o áudio/);
});

test('O idioma lido vem primeiro e substitui o palpite, mesmo em resolução menor',()=>{
  const store=trackStore();
  const high={...entry,infoHash:'b'.repeat(40),title:'Jardim S02E03 2160p',_seeds:300};
  store.store(hash,id,{audio:['en','en'],subtitles:[]});
  const list=streams([high,entry],store);
  assert.match(list[0].name,/Inglês\n1080p/);
  assert.match(list[1].name,/Inglês provável/);
  assert.match(list[0].description,/^⭐ Sugestão/);
  assert.doesNotMatch(list[1].description,/Sugestão/);
  assert.doesNotMatch(list[0].description,/\bEN\b|duplo|provável/);
  store.store(hash,id,{audio:['pt-BR','en'],subtitles:['pt']});
  const [br]=streams([entry],store);
  assert.match(br.name,/Dublado/);
  assert.match(br.description,/Português do Brasil e inglês/);
  assert.match(br.description,/Legenda em português/);
  assert.deepEqual(streams([entry],store,{allowDual:false}),[]);
  store.store(hash,id,{audio:['it','und'],subtitles:['pt-BR']});
  const [it]=streams([entry],store);
  assert.match(it.name,/Italiano/);
  assert.match(it.description,/Legenda em português/);
  assert.doesNotMatch(it.name+it.description,/Dublado|Inglês|UND/);
  assert.deepEqual(streams([entry],store,{mode:'leg'}),[]);
});

test('A bandeira, o país da busca e a legenda não definem o áudio',()=>{
  for(const title of ['🇧🇷','PT-BR Subs','Subs PT-BR','Dublado PT-PT','Legendas em português brasileiro'])
    assert.notEqual(classify({title}).kind,'dub',title);
  assert.match(streams([{...entry,_original:null}])[0].name,/Confira o áudio/);
  assert.match(streams([{...entry,behaviorHints:{filename:'Jardim.S02E03.ITA.mkv'}}])[0].name,/Italiano provável/);
  for(const code of ['und','pt','pt-PT']){
    const store=trackStore();
    store.store(hash,id,{audio:[code],subtitles:['pt']});
    const [card]=streams([entry],store);
    assert.doesNotMatch(card.name,/Dublado|Legendado|Inglês/);
    assert.match(card.name,/Português|Confira o áudio/);
    for(const mode of ['leg','dub'])assert.deepEqual(streams([entry],store,{mode}),[]);
  }
  const [card]=withChapters([{description:'T2 E3'}],[{key:'intro',end:190000,source:'IntroDB'}]);
  assert.equal(card.description,'T2 E3\nAbertura até 03:10');
});

test('Uma dublagem verificada recebe a única sugestão mesmo com várias opções em inglês',()=>{
  const store=trackStore();
  const items=['b','c','d'].map(c=>({...entry,infoHash:c.repeat(40)}));
  for(const x of items)store.store(x.infoHash,id,{audio:['en'],subtitles:[]});
  store.store(items[2].infoHash,id,{audio:['pt-BR','en'],subtitles:['pt-BR']});
  const list=streams(items,store).filter(x=>x.url);
  assert.equal(list.length,3);
  assert.match(list[0].name,/Dublado/);
  assert.deepEqual(list.filter(x=>x.description.includes('Sugestão')),[list[0]]);
});

test('Metadados incompletos preservam a indicação provável sem sobrepor idioma conhecido',()=>{
  const store=trackStore(),dub={...entry,title:'Jardim S02E03 1080p Dublado'};
  const list=audio=>{
    store.store(hash,id,{audio,subtitles:[]});
    return streams([entry,dub],store,{mode:'dub'}).filter(s=>s.url);
  };
  for(const code of ['und','pt'])assert.match(list([code])[0].name,/Dublado \(provável\)/);
  for(const code of ['en','pt-PT'])assert.deepEqual(list([code]),[]);
  assert.match(list(['pt-BR'])[0].name,/Dublado\n/);
});

test('Sem legenda interna, só oferece alternativa do cache e orienta a busca no player',()=>{
  const store=trackStore(),options={mode:'leg',externalSubs:true,episodes:false};
  assert.deepEqual(streams([entry],store,{...options,cached:new Set()}),[]);
  const [card]=streams([entry],store,options);
  assert.match(card.description,/Busque legenda/);
  assert.doesNotMatch(card.name,/Legendado/);
  store.store(hash,id,{audio:['en'],subtitles:[]});
  assert.match(streams([entry],store,options)[0].name,/Inglês\n/);
  store.store(hash,id,{audio:['en'],subtitles:['pt']});
  assert.match(streams([entry],store,options)[0].name,/Legendado/);
});

test('Português com região, português genérico e anúncio sem idioma têm prioridades diferentes',()=>{
  const store=trackStore();
  const items=['a','b','c'].map(c=>({...entry,title:'Jardim Dublado 1080p',infoHash:c.repeat(40)}));
  ['und','pt','pt-BR'].forEach((code,i)=>store.store(items[i].infoHash,id,{audio:[code],subtitles:[]}));
  const list=streams(items,store,{mode:'dub',playback:h=>'https://example.test/'+h[0]});
  assert.deepEqual(list.filter(s=>s.url).map(s=>s.url.at(-1)),['c','b','a']);
});

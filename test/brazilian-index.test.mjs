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
function setup(rows,files=[file],html) {
  const store=trackStore();
  const state={calls:[],ids:[],tickets:[],store,files};
  const req=async(u,options)=>{
    if(u.hostname==='v3.sg.media-imdb.com')return Response.json({d:[{id:imdb,l:'Blue Garden',y:2025}]});
    if(u.hostname==='query.wikidata.org')return Response.json({results:{bindings:[{name:{value:'Jardim Azul','xml:lang':'pt-br'},lang:{value:'en'}}]}});
    if(html&&u.hostname==='bitsearch.eu'&&u.searchParams.get('q')==='Blue Garden S02E03')
      return new Response(html);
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
  assert.equal(card.name,'Ideal • Dublado (provável)\n1080p • TorBox');
  assert.match(card.description,/T2 E3/);
  assert.doesNotMatch(JSON.stringify(card),/invalid|magnet|infoHash|\.darklyn/);
  for(const change of [{allowDual:false},{ceiling:720},{mode:'leg'}])
    assert.deepEqual(await s.resolve('series',id,{...prefs,...change}),[]);
  s.store.store(hash,id,{audio:['en'],subtitles:[]});
  assert.deepEqual(await s.resolve('series',id,{...prefs,mode:'dub'}),[]);
  s.store.store(hash,id,{audio:['pt-BR','en'],subtitles:['pt-BR']});
  const [checked]=await s.resolve('series',id,prefs);
  assert.equal(checked.name,'Ideal • Dublado\n1080p • TorBox');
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
});

test('O áudio duplo exige o título no arquivo e só entra em Dublado após a leitura da faixa',async()=>{
  const alt='a'.repeat(40);
  const html=(h,title='Blue Garden S02E03 1080p DUAL')=>`<div class="torrent-result-card bg">
    <a data-listed-torrent="1"> www.UIndex.org - ${title} </a>
    <span data-swarm-field="seeders">42</span>
    <a href="magnet:?xt&#x3D;urn:btih:${h}&amp;dn=x">link</a></div>`;
  const bad=html(hash,'Blue Garden S02E03-E04 Dual')+html(hash,'Outro S02E03 Dual')+
    html(hash,'Blue Garden S02E03 DUAL.exe')+html(hash+'a');
  const s=setup([], [file],bad+html(alt));
  const [unknown]=await s.resolve('series',id,prefs);
  assert.deepEqual(s.ids,[alt]);
  assert.match(unknown.name,/Áudio duplo provável/);
  assert.deepEqual(await s.resolve('series',id,{...prefs,mode:'dub'}),[]);
  s.store.store(alt,id,{audio:['en','pt-BR'],subtitles:[]});
  const [br]=await s.resolve('series',id,{...prefs,mode:'dub'});
  assert.equal(br.name,'Ideal • Dublado\n1080p • TorBox');
  assert.doesNotMatch(JSON.stringify(br),/magnet|infoHash|bitsearch/i);
  s.files=[{name:'Outra Serie S02E03.mkv'}];
  assert.deepEqual(await s.resolve('series',id,prefs),[]);
  const indexed={...row,title:'www.UIndex.org   -  '+row.title,files:[{path:file.name,size:'3.1 GB'}]};
  const both=setup([indexed],[file],html(hash)+html(alt));
  both.store.store(alt,id,{audio:['en'],subtitles:[]});
  const list=await both.resolve('series',id,prefs);
  assert.deepEqual(list.map(x=>x.name.split('\n')[0]),['Ideal • Dublado (provável)','Ideal • Inglês']);
  assert.deepEqual(both.tickets,[[hash,id],[alt,id]]);
});

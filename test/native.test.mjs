import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {nativeResolver, matches, feature} from '../src/native.mjs';
import {app} from '../src/server.mjs';
import {validateSettings} from '../src/providers.mjs';

const key='b'.repeat(48);
const prefs={mode:'todos',ceiling:1080};

test('A fonte nativa funciona sem manifestos de terceiros',async t=>{
  assert.throws(()=>validateSettings({key,native:true,providers:['https://example.org/manifest.json']}));
  const visited=[];
  const server=app({key,native:true},async url=>{
    visited.push(url.host);
    throw Error('Índice temporariamente indisponível');
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port+'/'+key+'/todos/1080/dual/';
  const m=await (await fetch(base+'manifest.json')).json();
  assert.equal(m.resources[1].name,'stream');
  const list=await (await fetch(base+'catalog/movie/'+m.catalogs[0].id+'.json')).json();
  assert.equal(list.metas[0].id,feature.id);
  const {streams}=await (await fetch(base+'stream/movie/'+feature.id+'.json')).json();
  assert.ok(streams.some(s=>s.name.includes('Dublado')));
  assert.ok(streams.some(s=>s.name.includes('Legendado') && s.subtitles?.[0].lang==='por'));
  assert.deepEqual(visited,['api.knaben.org']);
  assert.equal((await fetch(base.replace(key,'other')+'manifest.json')).status,404);
});

test('Recusa ano, episódio e pacotes incorretos',()=>{
  const movie={name:'Jardim Azul',year:2015};
  assert.ok(matches('Jardim.Azul.2015.1080p.PT-BR',movie));
  assert.ok(!matches('Jardim Azul 2018 Legendado',movie));
  assert.ok(!matches('Jardim Azul 2 2015 Dublado',movie));
  const episode={...movie,episode:'S01E01'};
  assert.ok(matches('Jardim Azul S01E01 1080p',episode));
  for (const s of ['S01E01E02','S01E01-E02','S01E010','S01','S01E04','S02E01'])
    assert.ok(!matches('Jardim Azul '+s+' 1080p',episode));
});

test('Busca própria consulta apenas metadados e índice direto e reusa resultados entre perfis',async ()=>{
  const calls=[];
  const resolve=nativeResolver(async u=>{
    calls.push(u.hostname);
    if (u.hostname==='v3.sg.media-imdb.com') return Response.json({d:[{id:'tt1000000',l:'Jardim Azul',y:2015}]});
    assert.equal(u.searchParams.get('q'),'Jardim Azul S02E03');
    const hit=(title,hash,seeders=7)=>({title:'Jardim.Azul.S02E03.'+title,hash:hash.repeat(40),seeders,bytes:100000000});
    return Response.json({hits:[hit('PT-BR.720p','a'),hit('Legendado.1080p','b'),hit('Dublado','c',0),
      hit('Unknown','d'),hit('SUBBED','e'),hit('Dublado','f'.repeat(2))]});
  });
  const result=await resolve('series','tt1000000:2:3',prefs);
  assert.equal(result.length,2);
  assert.equal((await resolve('series','tt1000000:2:3',{...prefs,mode:'leg'})).length,1);
  assert.deepEqual(calls,['v3.sg.media-imdb.com','api.knaben.org']);
});

test('A opção de teste obedece ao teto de resolução',async ()=>{
  const resolve=nativeResolver(async()=>Response.json({hits:[]}));
  const r=await resolve('movie',feature.id,{mode:'leg',ceiling:720});
  assert.equal(r.some(x=>x.url),false);
  assert.ok(r.every(x=>x.name.includes('Legendado')));
});

test('O registro aberto conhecido de Sintel recebe a legenda do estúdio',async ()=>{
  const resolve=nativeResolver(async()=>Response.json({hits:[
    {title:'Sintel (2010) 720p BRRip x264 -YTS',seeders:3,hash:'a'.repeat(40)}
  ]}));
  const result=await resolve('movie',feature.id,prefs);
  assert.ok(result.find(s=>s.infoHash)?.subtitles?.[0]?.url.endsWith('sintel_pt.srt'));
  assert.equal((await resolve('movie',feature.id,{...prefs,mode:'dub'})).some(s=>s.infoHash),false);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {once} from 'node:events';
import {classify, selectStreams} from '../src/filter.mjs';
import {app} from '../src/server.mjs';
import {providerBase} from '../src/providers.mjs';
import {snapshot} from '../scripts/demo.mjs';

const key='a'.repeat(48);
const providers=['https://one.example/config%7Ctest/manifest.json','https://two.example/manifest.json'];
const dubbed={name:'Canal\n1080p',title:'🇧🇷 Dublado [D]',url:'https://media.example/dub.mp4'};
const subbed={name:'Fonte 720p',title:'🇺🇸 Legendado [L]',url:'https://media.example/leg.mp4'};
const prefs={mode:'todos',ceiling:1080};
const select = (streams,options={})=>selectStreams([{label:'A',streams}],{...prefs,...options});
async function withServer(t,request) {
  const s=app({key,providers},request);
  s.listen(0,'127.0.0.1');
  await once(s,'listening');
  t.after(()=>s.close());
  return 'http://127.0.0.1:'+s.address().port;
}

test('Legendas e áudio são evidências diferentes',()=>{
  for (const [title,kind] of [
    ['Português brasileiro','dub'],['Legendado PT-BR','leg'],['🇧🇷 LEGENDADO','leg'],
    ['1080p.DUAL.Audio.PT-BR','dub'],['DUAL AUDIO','unknown'],['Subs: Português brasileiro','unknown'],
    ['English · Legendas PT-BR','unknown'],['Dublado e legendado','dub'],['DUBLADO','dub'],
    ['Audio original','unknown'],['🇺🇸 [L]','leg'],['🇵🇹 Portugal','unknown']
  ]) assert.equal(classify({title}).kind,kind,title);
  assert.equal(classify({behaviorHints:{filename:'filme.2160p.DUBLADO.mkv'}}).height,2160);
});

test('Seleciona por grupo, qualidade e áudio duplo sem vazar campos internos',()=>{
  const sample=[subbed,dubbed,dubbed,{title:'4K Dublado',url:'https://media.example/4k.mp4'},
    {title:'720p dual PT-BR',url:'https://media.example/dual.mp4'},null,{title:'Dublado',url:'file:///tmp/x'}];
  assert.deepEqual(select(sample).map(i=>i.url),[dubbed.url,'https://media.example/dual.mp4',subbed.url]);
  assert.equal(select(sample,{allowDual:false,mode:'dub'}).length,1);
  assert.equal(select(sample,{mode:'leg'})[0].url,subbed.url);
  assert.equal(select(sample,{ceiling:2160})[0].url,'https://media.example/4k.mp4');
  assert.equal(select([dubbed,{...dubbed,title:'Legendado'}]).length,0);
});

test('Mantém episódios diferentes, metadados de legenda e teto por grupo',()=>{
  const first={title:'[D] 1080p',infoHash:'a'.repeat(40),fileIdx:0,subtitles:[{lang:'por',url:'https://example.org/s.vtt'}]};
  const items=[first,first,{...first,fileIdx:1},subbed];
  assert.deepEqual(select(items).map(x=>x.fileIdx),[0,1,undefined]);
  assert.deepEqual(select(items)[0].subtitles,first.subtitles);
  assert.equal(select(items,{maxPerGroup:1}).length,2);
});

test('Os três manifestos estáticos resolvem catálogo, metadados e streams',()=>{
  for (const mode of ['todos','dub','leg']) {
    const get = path=>JSON.parse(readFileSync((mode==='todos'?'':mode+'/')+path));
    const m=get('manifest.json');
    const cat=get('catalog/movie/'+m.catalogs[0].id+'.json');
    const {meta}=get('meta/movie/'+cat.metas[0].id+'.json');
    const {streams}=get('stream/movie/'+meta.id+'.json');
    assert.equal(streams.filter(x=>x.ytId).length,mode==='todos'?2:1);
    assert.ok(streams.some(x=>x.url?.endsWith('/teste.mp4')));
    for (const [name,expected] of Object.entries(snapshot(mode))) assert.deepEqual(get(name),expected);
  }
});

test('Configurações, CORS, limites de rota e falha isolada de provedor',async t=>{
  let calls=0;
  const base=await withServer(t,async u=>{
    calls++;
    if (u.host==='two.example') return new Response('',{status:502});
    assert.equal(u.pathname,'/config%7Ctest/stream/series/tt1234567%3A1%3A2.json');
    return Response.json({streams:[subbed,dubbed]});
  });
  const p=base+'/'+key+'/leg/1080/single/';
  assert.equal((await fetch(base+'/health')).status,200);
  assert.equal((await fetch(base+'/config.local.json')).status,404);
  assert.equal((await fetch(base+'/wrong/dub/1080/dual/manifest.json')).status,404);
  const entry=await fetch(base+'/configure');
  assert.equal(entry.status,200);
  assert.ok(!(await entry.text()).includes(key));
  assert.equal((await fetch(p+'configure')).status,200);
  assert.equal((await fetch(p+'manifest.json',{method:'OPTIONS'})).status,204);
  const m=await fetch(p+'manifest.json');
  assert.equal(m.headers.get('access-control-allow-origin'),'*');
  const meta=await m.json();
  assert.equal(meta.name,'Ideal • Legendado');
  assert.ok(!JSON.stringify(meta).includes('one.example'));
  assert.equal((await fetch(p+'stream/movie/tt1234567%2Fetc.json')).status,404);
  assert.equal(calls,0);
  const response=await fetch(p+'stream/series/tt1234567:1:2.json');
  const data=await response.json();
  assert.equal(data.streams.length,1);
  assert.equal(data.streams[0].url,subbed.url);
  assert.equal(calls,2);
});

test('Consultas simultâneas usam uma requisição por provedor e preservam os perfis',async t=>{
  let calls=0;
  const base=await withServer(t,async()=>{
    calls++;
    await new Promise(r=>setTimeout(r,70));
    return Response.json({streams:[subbed,dubbed]});
  });
  const urls=await Promise.all(['dub','leg'].map(async mode=>{
    const r=await fetch(base+'/'+key+'/'+mode+'/1080/dual/stream/movie/tt1234567.json');
    return (await r.json()).streams[0].url;
  }));
  assert.deepEqual(urls,[dubbed.url,subbed.url]);assert.equal(calls,2);
});

test('Rejeita destinos inválidos e não expõe segredos em erros',async t=>{
  for (const bad of ['http://local/manifest.json','https://example.org','https://example.org/manifest.json?key=x']) assert.throws(()=>providerBase(bad));
  const base=await withServer(t,()=>{throw Error('segredo')});
  const r=await fetch(base+'/'+key+'/dub/720/dual/stream/movie/tt1234567.json');
  assert.equal(r.status,502);assert.doesNotMatch(await r.text(),/segredo/);
});

test('Ignora fontes ambíguas ou dependentes de cabeçalhos privados',()=>{
  const sources = [
    {...dubbed,externalUrl:'https://example.org/'},
    {...subbed,behaviorHints:{proxyHeaders:{request:{Authorization:'privado'}}}},
    {...subbed,url:'file:///tmp/video.mp4'}
  ];
  assert.deepEqual(select(sources),[]);
});

test('Respeita as duas formas de codificação dos IDs de séries e não reproduz o vídeo na API',async t=>{
  const paths=[];
  const base=await withServer(t,async url=>{
    paths.push(url.pathname);
    return Response.json({streams:[dubbed,subbed]});
  });
  for(const id of ['tmdb:123:4:5','tmdb%3A123%3A4%3A5']) {
    const r=await fetch(base+'/'+key+'/todos/1080/dual/stream/series/'+id+'.json');
    assert.equal(r.status,200);
    assert.equal((await r.json()).streams.length,2);
  }
  assert.equal(paths.length,4);
  assert.ok(paths.every(p=>p.endsWith('/stream/series/tmdb%3A123%3A4%3A5.json')));
});

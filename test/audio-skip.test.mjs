import {test} from 'node:test';
import assert from 'node:assert/strict';
import {episodeFile} from '../src/episodes.mjs';
import {probeTracks,lang,trackStore} from '../src/audio.mjs';
import {selectStreams} from '../src/filter.mjs';
import {markers,withChapters} from '../src/segments.mjs';

test('O leitor limita a faixa e distingue trilha de áudio de legenda',async()=>{
  const one=(hex,bytes)=>Buffer.concat([Buffer.from(hex,'hex'),Buffer.from([128+bytes.length]),bytes]);
  const track=(type,language)=>one('ae',Buffer.concat([one('83',Buffer.from([type])),one('22b59d',Buffer.from(language))]));
  const data=Buffer.concat([one('1a45dfa3',Buffer.alloc(0)),one('18538067',
    one('1654ae6b',Buffer.concat([one('ae',Buffer.concat([one('83',Buffer.from([1])),one('86',Buffer.from('V_AV1')),one('e0',Buffer.from([1]))])),track(2,'en'),track(17,'pt-BR')])) )]);
  const result=await probeTracks(async(_,options)=>{
    assert.equal(options.headers.Range,'bytes=0-262143');
    return new Response(data,{status:206,headers:{'content-range':'bytes 0-'+(data.length-1)+'/1000000'}});
  });
  assert.deepEqual(result.audio,['en']);
  assert.deepEqual(result.subtitles,['pt-BR']);
  assert.equal(lang('por'),'pt');assert.equal(lang('pt-PT'),'pt-PT');
  assert.equal(lang('por','Português Brasileiro'),'pt-BR');
  await assert.rejects(probeTracks(async()=>new Response('inteiro')),/range/);
  const store=trackStore();
  const hash='a'.repeat(40),id='tt3333333:2:1';
  store.store(hash,id,result);
  const batch=[{label:'X',streams:[{title:'Dublado 1080p',infoHash:hash}]}];
  assert.equal(selectStreams(store.annotate(batch,id),{mode:'dub',ceiling:1080}).length,0);
  assert.equal(selectStreams(store.annotate(batch,id),{mode:'leg',ceiling:1080}).length,1);
});

test('Escolhe intervalos seguros e ignora tempos incompatíveis',()=>{
  const seg=(start_ms,end_ms,match)=>({start_ms,end_ms,match});
  const result=markers({IntroDB:{intro:seg(86000,192000),recap:seg(0,85000)},
    SkipDB:{segments:{intro:seg(86000,180000,'out-of-range'),recap:seg(0,90000)}}});
  assert.deepEqual(result.map(x=>x.end),[85000,192000]);
  assert.equal(markers({SkipDB:{segments:{intro:seg(0,32000,'exact')}}},15).length,0);
  const options=withChapters([{name:'Ideal • Legendado\n1080p • TorBox',description:'X',url:'https://example.test/play/123'}],result);
  assert.match(options[0].title,/03:12/);
  assert.equal(options.length,1);
  assert.equal(options[0].externalUrl,undefined);
});

test('Bloqueia executáveis, atalhos, controles bidi e pacotes contaminados',async()=>{
  for(const name of ['a.exe','a.mp4.exe','a.eXe.mkv','a.lnk','a.cmd','a.iso','a.scr','a.\u202eexe.mkv','t.exe .mp4','a%2eexe.mkv']){
    assert.equal(episodeFile([{name}],'tt1234567'),null);
    assert.equal(episodeFile([{name:'a.mkv'},{name}],'tt1234567'),null);
  }
  for(const data of [Buffer.from('not a video'),Buffer.from('1a45dfa380','hex')]){
    await assert.rejects(probeTracks(async()=>new Response(data,{status:206,
      headers:{'content-range':'bytes 0-'+(data.length-1)+'/1000000'}})),/invalid video/);
  }
});

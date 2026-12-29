import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {probeTracks,lang,trackStore} from '../src/audio.mjs';
import {selectStreams} from '../src/filter.mjs';
import {markers,withChapters} from '../src/segments.mjs';

test('O leitor limita a faixa e distingue trilha de áudio de legenda',async()=>{
  const one=(hex,bytes)=>Buffer.concat([Buffer.from(hex,'hex'),Buffer.from([128+bytes.length]),bytes]);
  const track=(type,language)=>one('ae',Buffer.concat([one('83',Buffer.from([type])),one('22b59d',Buffer.from(language))]));
  const data=Buffer.concat([one('1a45dfa3',Buffer.alloc(0)),one('18538067',
    one('1654ae6b',Buffer.concat([track(2,'en'),track(17,'pt-BR')])) )]);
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
  assert.equal(options[1].externalUrl,'https://example.test/watch/123');
});

test('O player só pula ao clicar no botão visível no tempo certo',async()=>{
  const fake=()=>({addEventListener(k,fn){this[k]=fn;}});
  const v={...fake(),duration:3333,currentTime:0,readyState:1};
  const controls={video:v,'#jump':fake(),'#full':fake(),'#start':fake(),'#summary':fake()};
  const response={times:[{key:'recap',start:0,end:85000,source:'IntroDB'},
    {key:'intro',start:86000,end:192000,source:'IntroDB'}]};
  runInNewContext(readFileSync('public/watch.js','utf8'),{
    document:{querySelector:key=>controls[key]},location:{pathname:'/watch/test'},
    fetch:async()=>({ok:true,json:async()=>response})
  });
  await new Promise(r=>setImmediate(r));
  const btn=controls['#jump'];
  assert.equal(btn.textContent,'Pular resumo');btn.click();assert.equal(v.currentTime,85);
  assert.equal(btn.hidden,true);v.currentTime=86;v.timeupdate();
  assert.equal(btn.textContent,'Pular abertura');btn.click();assert.equal(v.currentTime,192);
  assert.equal(btn.hidden,true);
});

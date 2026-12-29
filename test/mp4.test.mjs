import {test} from 'node:test';
import assert from 'node:assert/strict';
import {probeTracks} from '../src/audio.mjs';

const cap=256*1024;
function box(type,...parts){
  const b=Buffer.concat([Buffer.alloc(8),...parts]);
  b.writeUInt32BE(b.length);b.write(type,4,'latin1');
  return b;
}
function sample({tail=false,codec='avc1',width=1920,duration=5000,extra=0}={}){
  const entry=Buffer.alloc(78);
  entry.writeUInt16BE(width,24);entry.writeUInt16BE(1080,26);
  const data=box('stsd',Buffer.from('0000000000000001','hex'),box(codec,entry));
  const track=(kind,name)=>{
    const mdhd=Buffer.alloc(24);
    mdhd.writeUInt32BE(100,12);mdhd.writeUInt32BE(duration,16);mdhd.writeUInt16BE(0x41f2,20);
    const hdlr=Buffer.concat([Buffer.alloc(8),Buffer.from(kind),Buffer.alloc(12),Buffer.from(name+'\0')]);
    return box('trak',box('mdia',box('mdhd',mdhd),box('hdlr',hdlr),
      box('minf',box('stbl',data,box('free',Buffer.alloc(320000))))));
  };
  const ftyp=box('ftyp',Buffer.from('isom0000'));
  const moov=box('moov',track('vide','Video'),track('soun','Português do Brasil'),track('subt',''),
    ...Array.from({length:extra},()=>box('free',Buffer.alloc(40000))));
  const mdat=box('mdat',Buffer.alloc(700000));
  return Buffer.concat([ftyp,...(tail?[mdat,moov]:[moov,mdat])]);
}

function server(data,change){
  const calls=[];
  const request=async(u,{headers,signal,redirect})=>{
    assert.equal(redirect,'error');assert.ok(signal);
    const [first,last]=headers.Range.slice(6).split('-').map(Number);
    calls.push({first,last,signal});
    const body=data.subarray(first,last+1);
    const total=data.length+(calls.length>1&&change==='size'?1:0);
    if(calls.length>1&&change==='200')return new Response(body);
    return new Response(body,{status:206,headers:{'content-range':'bytes '+first+'-'+last+'/'+total}});
  };
  return {calls,probe:()=>probeTracks(request,'https://example.test/file')};
}

test('MP4 com tabela grande no início ou no fim mantém o orçamento e o prazo',async()=>{
  for(const tail of [false,true]){
    const {calls,probe}=server(sample({tail}));
    const report=await probe();
    assert.equal(report.video,true);assert.equal(report.duration,50);
    assert.equal(report.codec,'avc1');
    assert.deepEqual(report.audio,['pt-BR']);assert.deepEqual(report.subtitles,['pt']);
    assert.equal(calls[0].last,cap-1);
    assert.ok(calls.length>1&&calls.length<=9&&report.bytes<=cap*2);
    assert.ok(calls.slice(1).every(x=>x.last-x.first+1<=cap/8&&x.signal===calls[0].signal));
  }
});

test('Rejeita MP4 inconsistente, caixa truncada, metadados ausentes e excesso de leituras',async()=>{
  const broken=sample();broken.writeUInt32BE(broken.length,broken.indexOf('trak')-4);
  const missing=sample();missing.write('free',missing.indexOf('mdat'));
  const invalid=sample();invalid.write('junk',8);
  for(const data of [broken,missing,invalid,sample().subarray(0,-1),sample({codec:'junk'}),sample({duration:0}),
    sample({width:0}),sample({extra:10})]){
    const s=server(data);
    await assert.rejects(s.probe());
    assert.ok(s.calls.length<=9);
  }
  for(const change of ['size','200'])await assert.rejects(server(sample(),change).probe(),/range/);
});

// Snapshot público e determinístico. Nunca lê configurações ou respostas de provedores.
import {pathToFileURL} from 'node:url';
import {mkdirSync,writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {manifest,profiles} from '../src/profiles.mjs';
import {selectStreams} from '../src/filter.mjs';

export const root = 'https://raw.githubusercontent.com/gabrielpgava/ideal-stremio/main/';
const official = [
  {title:'Dublado',ytId:'TkmbIPyNSFQ'},
  {title:'Legendado',ytId:'QUTRrn8G_bc'}
];

export function snapshot(mode) {
  const descriptor = manifest(mode,2160,true);
  const id = descriptor.catalogs[0].id;
  const meta = {id,type:'movie',name:'Ideal • Teste de idiomas',poster:root+'assets/poster.jpg',
    description:'Trailer oficial de Descendentes: País das Maravilhas Malvado, do Disney+ Brasil. Escolha uma versão pelo idioma. Se o player não abrir o YouTube, use a opção de navegador.'};
  const streams = selectStreams([{label:'Disney+ Brasil',streams:official.flatMap(s=>[
    s,{title:s.title,externalUrl:'https://www.youtube.com/watch?v='+s.ytId}
  ])}],{mode,ceiling:2160}).map(s=>({...s,name:s.name.split('\n')[0] + (s.ytId ? '\nYouTube' : '\nNavegador')}));
  streams.push({name:'Ideal • Teste MP4',description:'Vídeo de teste sem fala • 8 segundos',url:root+'assets/teste.mp4'});
  return {
    'manifest.json':descriptor,
    ['catalog/movie/'+id+'.json']:{metas:[meta]},
    ['meta/movie/'+id+'.json']:{meta},
    ['stream/movie/'+id+'.json']:{streams}
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const mode of Object.keys(profiles)) {
    for (const [name,payload] of Object.entries(snapshot(mode))) {
      const path = (mode === 'todos' ? '' : mode+'/') + name;
      mkdirSync(dirname(path),{recursive:true});
      writeFileSync(path,JSON.stringify(payload,null,2)+'\n');
    }
  }
}

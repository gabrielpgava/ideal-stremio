import {readFileSync} from 'node:fs';
import {readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {catalogCache} from './catalog-cache.mjs';

export const version='0.7.4';
function release(){
  try{
    const text=readFileSync(new URL('./.release',import.meta.url),'utf8').trim();
    const [,sha,seconds,generation]=/^(local|[a-f0-9]{40}) (\d{10})(?: ([1-9]\d{0,15}))?$/.exec(text);
    return {generation,sha:sha.slice(0,8),date:new Date(Number(seconds)*1000).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' (Brasília)'};
  }catch{return {sha:'local',date:'Sem registro'};}
}
const installed=release();

export function catalogStatus(directory){
  const disk=catalogCache(directory),root=join(directory,'catalog-v1');
  let snapshot,until=0;
  async function render(){
    let movies=0,episodes=0;
    const series=new Set();
    // Um diretório por vez. Não abrir os arquivos de mídia ou os resultados comprimidos.
    const shards=await readdir(root).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
    for(const shard of shards.filter(s=>/^\d\d$/.test(s))){
      for(const file of await readdir(join(root,shard))){
        if(/^movie-tt\d{5,12}\.gz$/.test(file))movies++;
        const match=/^series-(tt\d{5,12}):[1-9]\d{0,2}:[1-9]\d{0,3}\.gz$/.exec(file);
        if(match){episodes++;series.add(match[1]);}
      }
    }
    const s=disk.load(),now=Date.now(),hour=3600000;
    const rate=(s?.recent??[]).filter(at=>at>now-hour&&at<=now).length;
    const ready=s?.since<=now-hour;
    const fmt=n=>Number(n).toLocaleString('pt-BR');
    const time=new Date(now).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
    const state=!disk.space()?'Pausa por falta de espaço':!s?'Iniciando':
      ready&&!rate?'Sem avanço na última hora':'Indexação ativa';
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta http-equiv="refresh" content="60">
<title>Indexação • Ideal Stremio</title><link rel="stylesheet" href="/style.css">
<link rel="icon" href="/ideal.png"></head><body><main id="status">
<header><div><img src="/ideal.png" width="32" height="32" alt=""> Ideal Stremio</div>
<h1>${state}</h1></header>
<section><h2>Catálogo em cache</h2>
<dl><div><dt>Filmes</dt><dd>${fmt(movies)}</dd></div>
<div><dt>Séries</dt><dd>${fmt(series.size)}</dd></div>
<div><dt>Episódios</dt><dd>${fmt(episodes)}</dd></div></dl>
<p>Esses números contam fichas indexadas. Para encontrar vídeos, abra as fileiras do Ideal por idioma. O addon verifica o arquivo no TorBox de cada conta ao abrir a ficha.</p></section>
<section><h2>Varredura do catálogo</h2>
<dl><div><dt>Fichas percorridas</dt><dd>${fmt(s?.processed??0)}</dd></div>
<div><dt>${ready?'Última hora':'Desde o início da medição'}</dt><dd>${fmt(rate)}</dd></div>
<div><dt>Tempo por 1.000 fichas</dt><dd>${ready&&rate?fmt(Math.ceil(1000/rate))+' h':'—'}</dd></div></dl>
<p>${ready?'':'A estimativa começa após uma hora de medição. '}A fila geral inclui repetições e buscas sem resultado. Os populares também têm uma fila separada. O catálogo é descoberto por páginas e o total ainda é desconhecido.</p></section>
<section><h2>Servidor</h2>
${installed.generation?`<p>Atualizador assinado · Geração ${installed.generation}</p>`:''}
<dl class="release"><div><dt>Versão instalada</dt><dd>${version}</dd></div>
<div><dt>Revisão</dt><dd>${installed.sha}</dd></div>
<div><dt>Última atualização</dt><dd>${installed.date}</dd></div></dl></section>
<p>Painel atualizado em ${time} (Brasília) · Atualização automática a cada minuto</p>
</main></body></html>`;
  }
  return ()=>{
    if(Date.now()>=until){
      until=Date.now()+60000;
      snapshot=render();
    }
    return snapshot;
  };
}

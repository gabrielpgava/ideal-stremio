import {resolutions} from './profiles.mjs';
const normalize = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();

export function classify(stream,mode) {
  const text = [stream.name, stream.title, stream.description, stream.behaviorHints?.filename]
    .filter(s => typeof s === 'string').map(normalize).join('\n').replaceAll('_',' ');
  const labels={uhd:2160,'4k':2160,'8k':4320,'2k':1440,qhd:1440,fhd:1080};
  const sizes=/\b(?:(\d{3,4})[pi](?:24|25|30|50|60)?|(\d{3,5})\s*[x×]\s*(\d{3,4})|(4320|2160|1440|1080|720|576|480|360)|(4k|uhd|8k|2k|qhd|fhd))\b/g;
  let height=0;
  for(const [,lines,width,rows,bare,label] of text.matchAll(sizes)){
    const pixels=Number(lines||rows||bare||labels[label]);
    height=Math.max(height,pixels,width>=7680?4320:width>=3840?2160:0);
  }
  const sub = /\b(?:legendad[oa]s?|leg|subbed|sub(?:s)?[. -]?pt[. -]?br)\b|\[l\]/.test(text);
  const tracks=stream._audio?.audio;
  const incomplete=tracks?.some(code=>!languageName(code)||code==='pt');
  if(tracks&&stream._verified&&!(stream._verified==='unknown'&&incomplete)) {
    const leg=languageName(stream._subtitleAudio);
    const kind=mode==='leg'&&leg?'leg':stream._verified==='leg'&&!leg?'unknown':stream._verified;
    return {kind,height,dual:new Set(stream._audio.audio).size>1};
  }
  const dual = /\bdual(?:[ .-]?audio)?\b/.test(text);
  // A subtitle marker or flag in a subtitle list is not evidence of Brazilian audio.
  const audio = text.replace(/\b(?:legendas?|subs?|subtitles?|legendad[oa]s?)\b[^\n|]*/g,'');
  const explicitDub = /\bdublad[oa]s?\b|\[d\]|\b(?:dub|audio)[ .:-]*(?:pt[. -]?br|portugues brasileiro|br)\b/.test(audio);
  const portugal=/\b(?:pt[. -]?pt|portugues de portugal|european portuguese)\b/.test(audio);
  const pt = /\b(?:pt[. -]?br|portugues brasileiro|brazilian portuguese)\b/.test(audio);
  const subtitleOnly=/\bpt[. -]?br[. :-]*(?:subs?|subtitles?|legendas?)\b/.test(text);
  const dub = !portugal && (explicitDub || (pt && !subtitleOnly && (!sub || dual)));
  const kind = dub&&!tracks?.includes('pt-PT') ? 'dub' : sub ? 'leg' : 'unknown';
  return {kind,height,dual:dual||new Set(tracks).size>1};
}

function identity(s) {
  const fields = ['url','infoHash','externalUrl','ytId'].filter(key => s[key] != null);
  if (fields.length !== 1) return;
  if (typeof s.url === 'string' && /^https:\/\//i.test(s.url)) return 'url:' + s.url;
  if (typeof s.infoHash === 'string' && /^[a-f0-9]{40}$/i.test(s.infoHash))
    return 'bt:' + s.infoHash.toLowerCase() + ':' + (s.fileIdx ?? 'auto');
  if (typeof s.ytId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(s.ytId)) return 'yt:' + s.ytId;
  if (typeof s.externalUrl === 'string' && /^https:\/\//i.test(s.externalUrl)) return 'ext:' + s.externalUrl;
}

const names=new Intl.DisplayNames('pt-BR',{type:'language',fallback:'none'});
function languageName(code) {
  if(code==='pt-BR')return 'português do Brasil';
  if(code==='pt-PT')return 'português de Portugal';
  if(typeof code!=='string')return;
  const base=code.split('-')[0];
  if(/^[a-z]{2,3}$/.test(base)&&!['und','mul','zxx'].includes(base))return names.of(base);
}

// Only neutral releases can use the work's original language as a hint.
function probableAudio(s) {
  const text=normalize([s.title,s.behaviorHints?.filename].join(' ')).replaceAll('_',' ');
  if(/\b(?:dual|multi|dublad[oa]|dubbed|subs?|subtitles?|legendas?|pt|por|ptbr)\b/.test(text))return;
  const tags={eng:'en',english:'en',ingles:'en',ita:'it',italian:'it',italiano:'it',
    esp:'es',spa:'es',spanish:'es',espanol:'es',jpn:'ja',japanese:'ja',fre:'fr',french:'fr',ger:'de',german:'de'};
  const codes=new Set(text.split(/[^a-z]+/).map(word=>tags[word]).filter(Boolean));
  if(codes.size>1)return;
  const [code]=codes;
  return languageName(code??(s._unverified?s._original:null));
}

function audioCard(s,kind,dual,mode) {
  const tracks=s._audio;
  const audio=[...new Set((tracks?.audio??[]).map(languageName).filter(Boolean))];
  const subtitle=tracks?.subtitles.some(x=>x==='pt'||x==='pt-BR');
  const details=[];
  let text,rank=audio.length?3:1;
  if(kind==='dub'||kind==='leg'){
    text=kind==='dub'?'Dublado':'Legendado';
    if(s.infoHash&&!s.subtitles?.length&&!(kind==='dub'?s._verified==='dub':s._subtitleAudio)){
      text+=' (provável)';
      // Português sem região é mais informativo que um anúncio, mas não comprova PT-BR.
      rank=kind==='dub'&&tracks?.audio.includes('pt')?2:1;
    }
  } else if(audio.length) {
    text=audio[0][0].toUpperCase()+audio[0].slice(1);
  } else {
    const hint=!tracks&&(dual?'Dual-audio':probableAudio(s));
    if(!hint)rank=0;
    text=hint?hint[0].toUpperCase()+hint.slice(1)+' provável':'Confira o áudio';
  }
  if(mode==='dub'&&s._verified==='dub'&&dual)
    return {text,details:['Selecione o áudio em português do Brasil'],rank};
  if(mode==='leg'&&tracks&&s._subtitleAudio)
    return {text,details:['Selecione '+languageName(s._subtitleAudio)+' e legenda em português'],rank};
  if(audio.length>1) {
    const pair=audio.slice(0,2).join(' e ');
    details.push(pair[0].toUpperCase()+pair.slice(1)+(audio.length>2?' e mais':''));
  } else if(kind==='leg'&&audio.length)details.push('Áudio em '+audio[0]);
  else if(dual&&!tracks)details.push('Escolha o áudio ao assistir');
  if(subtitle)details.push('Legenda em português');
  else if(mode==='leg'&&kind==='unknown')details.push('Busque legenda em português no Stremio');
  return {text,details,rank};
}

export function eligible(info,stream,{ceiling,allowDual=true,maxGB}){
  const size=Number(stream.behaviorHints?.videoSize??stream._sizeBytes);
  return info.height<=ceiling&&(allowDual||!info.dual)&&
    (!maxGB||(!stream.infoHash&&!size)||(size>0&&size<=maxGB*1024**3));
}

const category=height=>resolutions.includes(height)?height:-1;

export function selectedQuality(height,options){
  if(options.limits)return options.qualities.includes(category(height));
  return !options.qualities||options.qualities.includes(height===576||height===360?480:height);
}

export function selectStreams(batches, options) {
  const { mode, preferred, priority, style, maxPerGroup=3, includeZero=false, cached=new Set(), playback, episodes=false, episode='' }=options;
  const unique = new Map();
  for (const { label, streams } of batches) {
    for (const s of streams) {
      if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
      if (s.url && s.behaviorHints?.proxyHeaders) continue;
      const key = identity(s);
      if (!key) continue;
      const info = classify(s,cached.has(s.infoHash)?mode:undefined);
      if(info.kind==='unknown'&&!(s._unverified&&(episodes||s._audio||cached.has(s.infoHash))))continue;
      let old = unique.get(key);
      // Um anúncio sem idioma não contradiz outro que identifica o áudio.
      if(old&&info.kind==='unknown'&&s._unverified&&old.kind!=='unknown')continue;
      if(old?.kind==='unknown'&&old.s._unverified&&info.kind!=='unknown')old=undefined;
      // Contradictory labels for the exact same file are not a reliable choice.
      if (old && old.kind !== info.kind) { old.conflict = true; continue; }
      const seeds=Number.isSafeInteger(s._seeds)?s._seeds:-1;
      if (!old) unique.set(key,{...info,label,s,seeds});
      else {
        old.seeds=Math.max(old.seeds,seeds);
        old.dual ||= info.dual;
        old.height=Math.max(old.height,info.height);
        if (!old.s.subtitles && s.subtitles) old.s=s;
      }
    }
  }
  const results = [];
  for (const kind of priority==='leg'?['leg','dub','unknown']:['dub','leg','unknown']) {
    const alternative=mode==='leg'&&kind==='unknown'&&options.externalSubs&&!results.length;
    if (mode !== 'todos' && mode !== kind&&!alternative) continue;
    const eligibleRows = [...unique.values()].filter(x => !x.conflict && x.kind === kind &&
      (!alternative||cached.has(x.s.infoHash)&&(!x.s._audio||x.s._audio.audio.some(code=>
        !languageName(code)||(!/^pt(?:-|$)/.test(code)&&(!x.s._original||code.split('-')[0]===x.s._original))))) &&
      (kind!=='unknown'||!results.length||cached.has(x.s.infoHash)&&x.s._audio?.audio.includes(x.s._original)) &&
      eligible(x,x.s,options))
      .map(x=>({...x,card:audioCard(x.s,kind,x.dual,mode)}))
      .sort((a,b)=>b.card.rank-a.card.rank || Number(category(b.height)===preferred)-Number(category(a.height)===preferred) || b.height-a.height ||
        Number(!!b.s._checkTitle)-Number(!!a.s._checkTitle) || b.seeds-a.seeds || Number(a.dual)-Number(b.dual));
    const selected=eligibleRows.filter(x=>selectedQuality(x.height,options)||(!options.limits&&!x.height&&!x.s.infoHash));
    const group=selected.length||!options.fallback?selected:eligibleRows.filter(x=>x.height>0&&x.height<preferred).slice(0,1);
    const seen=new Set();
    const fast=group.filter(({s})=>{
      if(!s.infoHash||!cached.has(s.infoHash))return false;
      // Pacotes distintos podem conter a mesma edição já verificada.
      const name=s.behaviorHints?.filename;
      if(!style||!name||!s._audio?.total)return true;
      const {total,duration,codec,audio,subtitles}=s._audio;
      const key=JSON.stringify([name,total,duration,codec,audio,subtitles]);
      if(seen.has(key))return false;
      seen.add(key);
      return true;
    });
    const direct=alternative?[]:group.filter(x=>(!x.s.infoHash||!cached.has(x.s.infoHash))&&(includeZero||(!x.s._pack&&x.seeds!==0)));
    const counts=new Map();
    for (const { s,height,dual,label,seeds,accelerated,card } of [
      ...fast.map(x=>({...x,accelerated:true})),...direct
    ]) {
      const bucket=category(height);
      const limit=options.limits?.[bucket]??maxPerGroup;
      const count=counts.get(bucket)||0;
      if(limit&&count>=limit)continue;
      counts.set(bucket,count+1);
      const quality = height===2160?'4K':height===4320?'8K':height?height+'p':'Resolução desconhecida';
      const size = Number(s.behaviorHints?.videoSize ?? s._sizeBytes);
      const suggested=accelerated&&!results.length&&(fast.length>1||(mode==='todos'&&s._verified==='dub'));
      const info = [suggested?'⭐ Sugestão':'',episode?'🎬 '+episode:'',
        size>0&&Number.isFinite(size)?('💾 '+(size<1073741824?Math.ceil(size/1048576)+' MB':(size/1073741824).toFixed(2).replace('.',',')+' GB')):'',
        !accelerated&&seeds>=0?seeds+(seeds===1?' fonte':' fontes'):'',
        accelerated?'':label,s.externalUrl?'Abrir no navegador':''].filter(Boolean).join(' · ');
      const detailsText=card.details.map(x=>(/^(Legenda|Busque)/.test(x)?'💬 ':'🔊 ')+x).join(' · ');
      const description = [info,detailsText].filter(Boolean).join('\n');
      const item = {name: 'Ideal • ' + (kind==='dub'?'🇧🇷 ':kind==='leg'?'🌎 ':'🔊 ') + card.text + '\n' + quality, description};
      if(style==='compact')item.description=detailsText;
      if(style==='detailed'){
        const file=s.behaviorHints?.filename||'';
        const format=s._audio?.format||String(file).match(/\.(mkv|webm|mp4|m4v)$/i)?.[1].toUpperCase();
        const audio=s._audio?.audio?.map(languageName).filter(Boolean).join(' / ');
        const codec=s._audio?.codec;
        const video=({AVC:'H.264',avc1:'H.264',avc3:'H.264',HEVC:'H.265',hvc1:'H.265',hev1:'H.265'})[codec]||codec;
        const details=[audio?'Áudio verificado: '+audio:'',video,format].filter(Boolean);
        item.description=[description,details.join(' · ')].filter(Boolean).join('\n');
      }
      const locator = s.url ? 'url' : s.infoHash ? 'infoHash' : s.ytId ? 'ytId' : 'externalUrl';
      item[locator] = s[locator];
      if (locator === 'infoHash') {
        if (Number.isInteger(s.fileIdx) && s.fileIdx >= 0) item.fileIdx = s.fileIdx;
        if (Array.isArray(s.sources)) item.sources = s.sources;
      }
      if (Array.isArray(s.subtitles)) item.subtitles = s.subtitles;
      const hints = s.behaviorHints ?? {};
      item.behaviorHints = {bingeGroup:['ideal',kind,label,height,dual?'dual':'single'].join('-')};
      for (const k of ['filename','notWebReady','videoSize','videoHash','countryWhitelist']) {
        if (hints[k] != null) item.behaviorHints[k] = hints[k];
      }
      if (s.url && !/\.mp4(?:\?|$)/i.test(s.url)) item.behaviorHints.notWebReady = true;
      if (accelerated) {
        delete item.infoHash;
        delete item.fileIdx;
        delete item.sources;
        item.url=playback(s.infoHash,!!s._pack);
        item.name+=' • ⚡ TorBox';
        item.behaviorHints.bingeGroup+='-torbox';
        item.behaviorHints.notWebReady=true;
      }
      if(episodes&&kind!=='unknown') {
        item.behaviorHints.bingeGroup=['ideal',kind,height,dual?'dual':'single',
          accelerated?'torbox':locator].join('-');
      }
      if(episodes&&kind==='unknown') delete item.behaviorHints.bingeGroup;
      results.push(item);
    }
  }
  return results;
}

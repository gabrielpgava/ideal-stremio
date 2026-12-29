const normalize = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();

export function classify(stream) {
  const text = [stream.name, stream.title, stream.description, stream.behaviorHints?.filename]
    .filter(s => typeof s === 'string').map(normalize).join('\n').replaceAll('_',' ');
  const height = [...text.matchAll(/\b(2160|1080|720|576|480|360)p?\b|\b(4k|uhd|8k|4320p?)\b/g)]
    .reduce((max, m) => Math.max(max, m[1] ? Number(m[1]) : /8k|4320/.test(m[2]) ? 4320 : 2160),0);
  const sub = /\b(?:legendad[oa]s?|leg|subbed|sub(?:s)?[. -]?pt[. -]?br)\b|\[l\]/.test(text);
  const dual = /\bdual(?:[ .-]?audio)?\b/.test(text);
  // A subtitle marker or flag in a subtitle list is not evidence of Brazilian audio.
  const audio = text.replace(/\b(?:legendas?|subs?|subtitles?|legendad[oa]s?)\b[^\n|]*/g,'');
  const explicitDub = /\bdublad[oa]s?\b|\[d\]|\b(?:dub|audio)[ .:-]*(?:pt[. -]?br|portugues brasileiro|br)\b/.test(audio);
  const pt = /\b(?:pt[. -]?br|portugues brasileiro|brazilian portuguese|brazilian)\b|🇧🇷/.test(audio);
  const dub = explicitDub || (pt && (!sub || dual));
  const kind = dub ? 'dub' : sub ? 'leg' : 'unknown';
  return { kind, height, dual };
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

export function selectStreams(batches, { mode, ceiling, allowDual=true, maxPerGroup=5, includeZero=false, cached=new Set(), playback, episodes=false }) {
  const unique = new Map();
  for (const { label, streams } of batches) {
    for (const s of streams) {
      if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
      if (s.url && s.behaviorHints?.proxyHeaders) continue;
      const key = identity(s);
      if (!key) continue;
      const info = classify(s);
      if (s._audio && s._verified) {
        info.kind=s._verified;
        info.dual=new Set(s._audio.audio).size>1;
      }
      if(info.kind==='unknown' && !((episodes||s._audio) && s._unverified)) continue;
      const old = unique.get(key);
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
  for (const kind of ['dub','leg','unknown']) {
    if(kind==='unknown'&&results.length) continue;
    if (mode !== 'todos' && mode !== kind) continue;
    const group = [...unique.values()].filter(x => !x.conflict && x.kind === kind &&
      x.height <= ceiling && (allowDual || !x.dual))
      .sort((a,b)=>b.height-a.height || b.seeds-a.seeds || Number(a.dual)-Number(b.dual));
    const fast=group.filter(x=>x.s.infoHash && cached.has(x.s.infoHash)).slice(0,maxPerGroup);
    const direct=group.filter(x=>includeZero||(!x.s._pack&&x.seeds!==0)).slice(0,maxPerGroup);
    for (const { s,height,dual,label,seeds,accelerated } of [
      ...fast.map(x=>({...x,accelerated:true})),...direct
    ]) {
      const languages=s._audio?.audio??[];
      const language=kind==='dub'?'Dublado':kind==='leg'?'Legendado':
        languages.includes('pt')?'Português sem região':languages.includes('pt-PT')?'Português de Portugal':
        languages.length&&!languages.includes('und')?'Áudio '+[...new Set(languages)].join('/').toUpperCase():'Idioma não confirmado';
      const quality = height ? height + 'p' : s.ytId || s.externalUrl ? 'YouTube' : 'Resolução não informada';
      const bytes = s.behaviorHints?.videoSize ?? s._sizeBytes;
      const size = ['number','string'].includes(typeof bytes) ? Number(bytes) : 0;
      const description = [s._audio?'Faixas '+[...new Set(languages)].join(' / ').toUpperCase()+
        (s._audio.subtitles.some(x=>x==='pt'||x==='pt-BR')?' • Legenda PT':''):kind==='unknown'?'Confira áudio e legendas no player':'',accelerated?'TorBox • Em cache':s.infoHash?'P2P':'',label, dual ? 'Dual • selecione a faixa de áudio' : '',
        size > 0 && Number.isFinite(size) ? (size/1073741824).toFixed(2) + ' GB' : '',
        seeds>=0 ? seeds+' seed'+(seeds===1?'':'s'):'', s.ytId ? 'YouTube' : '', s.externalUrl ? 'Abrir no navegador' : ''].filter(Boolean).join(' · ');
      const item = {name: 'Ideal • ' + language + '\n' + quality, description, title: description};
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
        item.name+=' • TorBox';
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

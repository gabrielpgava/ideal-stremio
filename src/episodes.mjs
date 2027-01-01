// A title or a TorBox file must identify the exact episode, including specials.
// Season collections are never returned directly as torrents.
const simplify=value=>String(value).normalize('NFD').replace(/\p{M}/gu,'')
  .toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function episodeId(title) {
  const s=simplify(title);
  const tags=[...s.matchAll(/\b(?:[st]\s*0*(\d{1,3})\s*e(?:p)?\s*0*(\d{1,4})|0*(\d{1,3})x0*(\d{1,4}))\b/g)];
  if(tags.length!==1) return null;
  const [tag]=tags;
  const rest=s.slice(tag.index+tag[0].length).trim();
  if(/^(?:e(?:p)?\s*\d+|(?:ate|to)\s+\d+|\d{1,3})(?:\s|$)/.test(rest)&&!/^(?:480|576|720)\s/.test(rest)) return null;
  return {season:+(tag[1]??tag[3]),number:+(tag[2]??tag[4]),index:tag.index};
}
export function episodeMatch(title,m) {
  const s=simplify(title);
  if(/\b(?:trailer|sample|bonus|collection|soundtrack|ost|camrip|hdcam|telesync|xxx)\b/.test(s)) return;
  for(const name of [m.name,...(m.aliases??[])]) {
    const prefix=simplify(name);
    if(!prefix||!s.startsWith(prefix+' ')) continue;
    const rest=s.slice(prefix.length+1).replace(new RegExp('^'+m.year+' '),'');
    const tag=episodeId(rest);
    if(tag) {
      if(!tag.index&&tag.season===m.season&&tag.number===m.number) return 'episode';
      continue;
    }
    if(/\b(?:e(?:p)?\s*\d+|[st]\d+e|episodio|episode)\b/.test(rest)||/\b[st]\d+e\d/.test(rest)) continue;
    const group=/^(?:[st]\s*0*(\d+)|(?:season|temporada)\s*0*(\d+)|0*(\d+)(?:a|ordf)?\s+temporada)\b/.exec(rest);
    if(group&&+(group[1]??group[2]??group[3])===m.season) return 'pack';
  }
}
// Treat the list as untrusted. Never fall back to the largest file in a pack.
export function suspicious(value) {
  const text=String(value??'').normalize('NFKC');
  return /[\p{Cf}\p{Cc}]|(?:^|[\\/])\.(?:[\\/]|$)|[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069]|%[0-9a-f]{2}|(?:^|[\\/])\.\.(?:[\\/]|$)|\.\s*(?:exe|gz|bz2|xz|zst|tar|cab|vhdx?|bin|deb|rpm|py|pl|rb|php|vb|scf|webloc|command|psm1|svg|scr|com|dll|bat|cmd|pif|js|jse|hta|msi|msix|msp|vbs|vbe|ps1|wsf|wsh|reg|lnk|url|app|dmg|pkg|iso|img|zip|rar|7z|jar|apk|sh|desktop|html?|cpl|chm|torrent|m3u8?)(?:[^\p{L}\p{N}]|$)/iu.test(text);
}
export function filename(f) {
  return (f.short_name??f.name??f.filename??'').split(/[\\/]/).pop();
}
const video=/\.(mkv|mp4|m4v|webm)$/i;
function safe(f,proxy) {
  if(!f) return false;
  const names=[f.name,f.short_name,f.filename].filter(x=>x!=null);
  // Somente o proxy pede um único vídeo por ID. Nunca abre ou entrega o atalho.
  const shortcut=proxy&&Number.isInteger(f.size)&&f.size>0&&f.size<=4096&&
    names.every(x=>typeof x==='string'&&/\.url$/i.test(x));
  if(!names.length||[...names,f.path??'folder'].some(x=>typeof x!=='string'||!x.trim()||
    x!==x.trim()||suspicious(shortcut?x.replace(/\.url$/i,''):x)||/^(?:[\\/]|[a-z]:)|[. ]([\\/]|$)/i.test(x)))return false;
  const base=filename(f);
  if(names.some(x=>x.split(/[\\/]/).pop()!==base))return false;
  if(f.path&&/\.[a-z0-9]{2,5}$/i.test(f.path)&&f.path.split(/[\\/]/).pop()!==base)return false;
  if(f.size!=null&&(!Number.isSafeInteger(+f.size)||+f.size<=0))return false;
  if(shortcut)return !video.test(base.slice(0,-4));
  if(!video.test(base))return /\.(?:srt|vtt|ass|ssa|sub|idx|nfo|txt|jpg|jpeg|png|sfv)$/i.test(base);
  if(video.test(base.slice(0,base.lastIndexOf('.'))))return false;
  return [f.mimetype,f.mime_type,f.mime,f.type].every(x=>x==null||
    /^(?:video|video\/(?:mp4|x-m4v|x-matroska|webm)|application\/octet-stream)$/i.test(x));
}
export function episodeFile(files,id,{proxy=false}={}) {
  if(!Array.isArray(files)||!files.length||files.some(f=>!safe(f,proxy)))return null;
  const ids=files.map(f=>f.id).filter(x=>x!=null);
  if(new Set(ids).size!==ids.length)return null;
  const [,season,number]=id.split(':');
  const items=files.filter(f=>{
    const name=filename(f);
    if(!video.test(name)||[f.name,f.path,name].some(x=>/(?:^|[^\p{L}\d])(?:sample|trailer|extras?|bonus|amostra)(?:[^\p{L}\d]|$)/iu.test(x)))return false;
    // Um anúncio do site pode acompanhar o vídeo principal em qualquer pacote.
    if(/^(?:acesse|visite) (?:o |nosso )?(?:site |canal )?oficial\b/.test(simplify(name)))return false;
    const tag=episodeId(name);
    if(!season)return !tag&&!/\b(?:[st]\d+[\s._-]*e|[0-9]+x)\d/i.test(name);
    return tag?.season===+season&&tag.number===+number;
  });
  return items.length===1?items[0]:null;
}

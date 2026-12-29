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
  return /[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069]|%[0-9a-f]{2}|(?:^|[\\/])\.\.(?:[\\/]|$)|\.\s*(?:exe|scr|com|dll|bat|cmd|pif|js|jse|hta|msi|msix|msp|vbs|vbe|ps1|wsf|wsh|reg|lnk|url|app|dmg|pkg|iso|img|zip|rar|7z|jar|apk|sh|desktop|html?|cpl|chm|torrent|m3u8?)(?:[^\p{L}\p{N}]|$)/iu.test(text);
}
export function episodeFile(files,id,strict=false) {
  if(!Array.isArray(files)||!files.length||files.some(f=>!f||[f.name,f.short_name,f.filename,f.path].some(suspicious)))return null;
  const [,season,number]=id.split(':');
  const all=(files??[]).filter(f=>{
    const name=String(f.short_name??f.name??f.filename??'').split('/').pop();
    return /\.(?:mkv|mp4|m4v|webm)$/i.test(name)&&
      !/(?:^|[ ._-])(?:sample|trailer|extras?|bonus)(?:[ ._-]|$)/i.test(name);
  });
  const items=all.filter(f=>{
    const name=String(f.short_name??f.name??f.filename).split('/').pop();
    const tag=episodeId(name);
    if(!season) return !tag;
    if(tag) return tag.season===+season&&tag.number===+number;
    return !strict&&all.length===1&&!/(?:[st]\d+e\d+|\d+x\d+|\bep?\s*\d+)/i.test(name);
  });
  return items.length===1?items[0]:null;
}

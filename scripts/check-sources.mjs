// Only query public metadata for an open movie and an example TV identifier.
// No content URLs, credentials, torrent identifiers or video are printed or fetched.
const probes={
  'IMDb BR':'https://api.imdbapi.dev/titles/tt0133093/akas',
  'Knaben':'https://api.knaben.org/v2/search?q=Sintel+2010&c=3000000&o=seeders&s=10',
  'TPB':'https://apibay.org/q.php?q=tt1727587&cat=200',
  'YTS':'https://yts.bz/api/v2/list_movies.json?query_term=tt1727587',
  'EZTV':'https://eztvx.to/api/get-torrents?imdb_id=6048596&limit=1',
  'AnimeTosho':'https://feed.animetosho.org/json?q=Sintel',
  'Nyaa':'https://nyaa.si/?page=rss&c=1_0&q=Sintel',
  'TorBox':'https://api.torbox.app/v1/api/user/me'
};
for (const [name,url] of Object.entries(probes)) {
  try {
    const r=await fetch(url,{signal:AbortSignal.timeout(4500),redirect:'manual'});
    if (!r.ok) {console.log(name,r.status,r.headers.get('location')?.split('?')[0]??'');continue;}
    const raw=await r.text();
    if (raw.startsWith('<?xml')) {console.log(name,r.status,'RSS',raw.includes('rss'));continue;}
    try {
      const obj=JSON.parse(raw);
      const row=obj.akas?.find(a=>Object.values(a).includes('BR'));
      console.log(name,r.status,Array.isArray(obj)?obj.length:Object.keys(obj).slice(0,6).join(','),
        row?Object.keys(row).join(','):Object.keys(obj.akas?.[0]??{}).join(','));
    } catch {console.log(name,r.status,'sem JSON');}
  } catch(e){ console.log(name,e.cause?.code??e.name); }
}

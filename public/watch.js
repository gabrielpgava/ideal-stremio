(()=>{
  const el=s=>document.querySelector(s),v=el('video'),btn=el('#jump');
  const ref=location.pathname.split('/').pop();
  let times=[],current,seq=0;
  const fmt=n=>String(Math.floor(n/60000)).padStart(2,'0')+':'+String(Math.floor(n/1000)%60).padStart(2,'0');
  function refresh(){
    const ms=v.currentTime*1000;
    current=times.find(t=>ms>=t.start&&ms<t.end);
    btn.hidden=!current;
    if(current) btn.textContent=current.key==='recap'?'Pular resumo':'Pular abertura';
  }
  async function load(duration){
    const version=++seq;
    try {
      const r=await fetch('/segments/'+ref+(duration?'?duration='+Math.round(duration):''));
      if(!r.ok) throw Error();
      const data=await r.json();
      if(version!==seq)return;
      times=data.times;
      el('#summary').textContent=times.map(t=>(t.key==='intro'?'Abertura':'Resumo')+' '+fmt(t.start)+' – '+fmt(t.end)+' · '+t.source).join('   |   ')||'Sem marcações confirmadas para esta versão.';
      refresh();
    } catch {el('#summary').textContent='Marcações indisponíveis. Reabra o episódio no Stremio.';}
  }
  function error(){el('#info').textContent='O navegador não conseguiu tocar esta versão. Volte ao Stremio e selecione a opção TorBox normal.';}
  v.addEventListener('error',error);
  v.addEventListener('loadedmetadata',()=>{if(Number.isFinite(v.duration))load(v.duration);});
  for(const evt of ['timeupdate','seeking','seeked','play'])v.addEventListener(evt,refresh);
  btn.addEventListener('click',()=>{
    if(!current||!v.readyState)return;
    v.currentTime=current.end/1000;
    refresh();
  });
  el('#start').addEventListener('click',()=>{
    if(!v.getAttribute('src'))v.src='/play/'+ref;
    v.play().catch(error);
  });
  el('#full').addEventListener('click',()=>el('.screen').requestFullscreen?.().catch(()=>{}));
  load();
})();

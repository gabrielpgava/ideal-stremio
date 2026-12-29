const [key,...partsPath] = location.pathname.split('/').slice(1).filter(Boolean);
const guard=partsPath.length===5?partsPath.shift():'';
const [mode,max,dual]=partsPath;
if (key === 'configure') {
  document.querySelector('#access').hidden = false;
  document.querySelector('#login').addEventListener('submit', async event => {
    event.preventDefault();
    const input = document.querySelector('#access-key').value.trim();
    const error = document.querySelector('#error');
    const parts = input.replace(/^https?:\/\/[^/]+/,'').split('#')[0].replace(/^\//,'').split('/');
    const token = parts.shift();
    if (!/^[a-zA-Z0-9_-]{32,100}$/.test(token)) {
      error.textContent = 'Confira o link ou a chave do Ideal.';
      return;
    }
    const rotated=/^[a-f0-9-]{36}$/.test(parts[0])?parts.shift()+'/':'';
    const profile = parts.slice(0,3).join('/');
    const valid = /^(dub|leg|todos)\/(480|720|1080|2160)\/(dual|single)$/.test(profile);
    const path = '/' + token + '/' + (valid ? rotated + profile + '/' : '') + 'configure';
    try {
      const response = await fetch(path,{method:'HEAD'});
      if (response.ok) location.assign(path);
      else error.textContent = 'Este link ou chave não pertence a este servidor.';
    } catch {
      error.textContent = 'Sem conexão. Tente novamente.';
    }
  });
} else {
  document.querySelector('#install').hidden = false;
  const form = document.querySelector('#preferences');
  if(form.hidden&&!location.hash){
    document.querySelector('#managed').hidden=false;
    if(!['dub','leg','todos'].includes(mode))document.querySelector('#install').hidden=true;
  }
  if (['dub','leg','todos'].includes(mode)) {
    form.elements.max.value = max;
    form.elements.dual.checked = dual === 'dual';
  }
  for (const profile of ['dub','leg','todos']) {
    const panel = document.querySelector('#'+profile);
    const url = panel.querySelector('input');
    const status = panel.querySelector('output');
    function update() {
      const fixed=form.dataset?.fixed==='yes';
      const path = [key,form.dataset?.token??guard,profile,fixed?'1080':form.elements.max.value,
        fixed||form.elements.dual.checked?'dual':'single','manifest.json'].filter(Boolean).join('/');
      url.value = location.origin + '/' + path;
      panel.querySelector('.primary').href = 'https://web.stremio.com/#/addons?addon=' + encodeURIComponent(url.value);
      panel.querySelector('.app').href = 'stremio://' + location.host + '/' + path;
      status.textContent = '';
    }
    form.addEventListener('change',update);
    panel.querySelector('button').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(url.value);
        status.textContent = 'Link copiado.';
      } catch {
        panel.querySelector('.link').open = true;
        url.focus();
        url.select();
        status.textContent = 'Copie o texto selecionado e cole no Stremio.';
      }
    });
    update();
  }
}

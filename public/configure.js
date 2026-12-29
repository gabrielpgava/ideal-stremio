const form = document.querySelector('form');
const url = document.querySelector('#link');
const statusLine = document.querySelector('#status');
const [key, mode, max, dual] = location.pathname.split('/').slice(1);
if (['dub','leg','todos'].includes(mode)) {
  form.elements.mode.value = mode;
  form.elements.max.value = max;
  form.elements.dual.checked = dual === 'dual';
}
function update() {
  const values = new FormData(form);
  const path = [key,values.get('mode'),values.get('max'),values.has('dual')?'dual':'single','manifest.json'].join('/');
  url.value = location.origin + '/' + path;
  const open = document.querySelector('#open');
  open.href = 'stremio://' + location.host + '/' + path;
  open.textContent = 'Instalar ' + {dub:'Dublado',leg:'Legendado',todos:'perfil combinado'}[values.get('mode')];
  statusLine.textContent = '';
}
form.addEventListener('change',update);
document.querySelector('#copy').addEventListener('click',async()=>{
  try {
    await navigator.clipboard.writeText(url.value);
    statusLine.textContent = 'Link copiado. Cole na busca de complementos do Stremio.';
  } catch {
    url.focus(); url.select();
    statusLine.textContent = 'Copie o texto selecionado e cole no Stremio.';
  }
});
update();

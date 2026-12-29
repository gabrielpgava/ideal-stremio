import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { providerBase } from '../src/providers.mjs';

const key = randomBytes(24).toString('hex');
if (process.argv.includes('--native')) {
  writeFileSync('config.local.json',JSON.stringify({key,native:true},null,2)+'\n',{flag:'wx',mode:0o600});
  console.log('Modo nativo. A chave foi criada somente neste servidor.');
  console.log('Configuração privada em /'+key+'/configure');
  process.exit(0);
}
const providers = [];
const input = createInterface({input:process.stdin,output:process.stdout});
try {
  console.log('Informe apenas manifestos HTTPS de fontes que você tem autorização para usar. As URLs ficam no seu servidor.');
  while (providers.length < 8) {
    const value = (await input.question('URL do manifesto (Enter para concluir) ')).trim();
    if (!value) break;
    try { providerBase(value); } catch { console.log('URL inválida. Use https://…/manifest.json'); continue; }
    if (!providers.includes(value)) providers.push(value);
  }
  if (providers.length) {
    writeFileSync('config.local.json',JSON.stringify({key,providers},null,2)+'\n',{flag:'wx',mode:0o600});
    console.log('Execute npm start e acesse o link privado neste computador.');
    console.log('http://127.0.0.1:7000/'+key+'/configure');
  } else console.log('Nenhum provedor salvo.');
} catch {
  console.error('Não foi possível criar config.local.json. Nenhuma configuração existente foi substituída.');
  process.exitCode=1;
} finally { input.close(); }

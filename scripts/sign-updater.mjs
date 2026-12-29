// Exclusivo do mantenedor, em um checkout revisado. A chave nunca viaja no pacote.
import {sign,verify} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {payload} from '../deploy/verify.mjs';
const generation=Number(process.argv[2]);
const file='deploy/updater.json';
if(existsSync(file)&&generation<=JSON.parse(readFileSync(file)).generation)throw Error('Use uma geração maior');
const data=payload('.',generation);
const signature=sign(null,data,readFileSync(homedir()+'/.config/ideal-stremio/updater.pem'));
if(!verify(null,data,readFileSync('deploy/updater.pub'),signature))throw Error('Chave incorreta');
writeFileSync(file,JSON.stringify({generation,signature:signature.toString('base64')})+'\n');

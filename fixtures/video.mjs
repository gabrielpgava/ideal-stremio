const one=(hex,bytes)=>Buffer.concat([Buffer.from(hex,'hex'),Buffer.from([128+bytes.length]),bytes]);
const track=(type,language)=>one('ae',Buffer.concat([one('83',Buffer.from([type])),one('22b59d',Buffer.from(language))]));
export function mkv(){
  const header=one('1a45dfa3',one('4282',Buffer.from('matroska')));
  const length=Buffer.alloc(4);
  length.writeUInt32BE(0x10000000+1000000-header.length-8);
  return Buffer.concat([header,Buffer.from('18538067','hex'),length,
    one('1549a966',one('4489',Buffer.from('47700000','hex'))),
    one('1654ae6b',Buffer.concat([one('ae',Buffer.concat([one('83',Buffer.from([1])),
      one('86',Buffer.from('V_AV1')),one('e0',Buffer.from('b08140ba8140','hex'))])),
      track(2,'en'),track(17,'pt-BR')]))]);
}

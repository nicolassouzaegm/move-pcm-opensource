/** Mesma normalização do programa Windows, para que as regras antigas continuem valendo. */
export function normalizar(texto: string): string {
  const semAcento = texto.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
  return (semAcento.match(/[a-z0-9]+/g) ?? []).join(' ');
}

const PREFIXO =
  /^\s*(?:PIX\s+ENVIADO(?:\s+INTERNO)?|PIX\s+RECEBIDO(?:\s+INTERNO)?|DEB\s+FUNDO|COMPRA\s+CART[AÃ]O)\s*[-–—:]\s*/i;
const ESTABELECIMENTO = /^\s*No\s+estabelecimento\s+/i;
const CODIGO_CP = /^\s*Cp\s*:\s*[0-9]{5,}\s*[-–—:]\s*/i;
const REFERENCIA = /^\s*[0-9]{4,}\s+[0-9]{5,}(?:\s*[-–—:]\s*|\s+)/;

/** Tira só os prefixos técnicos do banco. O texto original continua guardado no extrato. */
export function descricaoParaAuvo(original: string): string {
  const bruto = original.trim().replace(/\s+/g, ' ');
  const prefixo = PREFIXO.exec(bruto);
  if (!prefixo) return bruto;
  let resto = bruto.slice(prefixo[0].length).trim();
  if (/COMPRA/i.test(prefixo[0])) resto = resto.replace(ESTABELECIMENTO, '').trim();
  if (/PIX/i.test(prefixo[0])) resto = resto.replace(CODIGO_CP, '').trim().replace(REFERENCIA, '').trim();
  return resto || bruto;
}

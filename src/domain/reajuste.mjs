// Simulação de reajuste. O índice e o prazo de aviso vêm do contrato e são digitados por quem confere.
// percentual: texto como "4,62" ou "-0,35", com até 4 casas. Devolve null se não der para ler.
export function percentual(texto){
 const m=/^(-?)(\d{1,3})(?:[,.](\d{1,4}))?$/.exec(String(texto??'').trim().replace(/\s*%$/,''));
 if(!m)return null;
 const v=Number(m[2]+'.'+(m[3]??'0'));
 return m[1]?-v:v;
}
export function reajustar(centavos,pct){
 // Em décimos de milésimo de ponto, para não arrastar erro de casa decimal.
 const novo=Math.round(centavos*(1_000_000+Math.round(pct*10_000))/1_000_000);
 return {novo,diferenca:novo-centavos};
}
export function limiteDoAviso(vigencia,dias){
 const d=new Date(vigencia+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-dias);
 return d.toISOString().slice(0,10);
}

// Índices do Banco Central (SGS): variação mensal.
export const INDICES=[['IPCA',433],['INPC',188],['IGP-M',189]];
export function proximoReajuste(base){
 const [a,m,d]=base.split('-').map(Number);
 const fim=new Date(Date.UTC(a+1,m,0)).getUTCDate();
 return new Date(Date.UTC(a+1,m-1,Math.min(d,fim))).toISOString().slice(0,10);
}
export const noMesDoReajuste=(base,hoje)=>proximoReajuste(base).slice(0,7)<=hoje.slice(0,7);
// serie: [{data:'01/11/2026',valor:'0.39'}]. Acumula os 12 meses mais recentes antes do mês do reajuste.
export function acumulado12(serie,vencimento){
 const meses=new Map();
 for(const i of serie){const m=/^\d{2}\/(\d{2})\/(\d{4})$/.exec(i.data),v=Number(i.valor);if(m&&Number.isFinite(v)&&m[2]+'-'+m[1]<vencimento.slice(0,7))meses.set(m[2]+'-'+m[1],v);}
 const ultimos=[...meses.keys()].sort().slice(-12);
 if(ultimos.length<12)return null;
 const n=k=>Number(k.slice(0,4))*12+Number(k.slice(5));
 if(n(ultimos[11])-n(ultimos[0])!==11)return null;
 const fator=ultimos.reduce((f,k)=>f*(1+meses.get(k)/100),1);
 return {pct:Math.round((fator-1)*1_000_000)/10_000,de:ultimos[0],ate:ultimos[11]};
}
// O maior acumulado é o mais favorável para quem cobra.
export const maisFavoravel=lista=>lista.reduce((melhor,i)=>!melhor||i.pct>melhor.pct?i:melhor,null);
export async function buscarIndices(vencimento,buscar=fetch){
 const [a,m]=vencimento.split('-').map(Number);
 const br=d=>d.toISOString().slice(0,10).split('-').reverse().join('/');
 const inicio=br(new Date(Date.UTC(a,m-17,1))),fim=br(new Date(Date.UTC(a,m-1,0)));
 return Promise.all(INDICES.map(async([nome,codigo])=>{
  const r=await buscar(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados?formato=json&dataInicial=${inicio}&dataFinal=${fim}`);
  if(!r.ok)throw new Error(nome+' indisponível');
  const acc=acumulado12(await r.json(),vencimento);
  if(!acc)throw new Error(nome+' incompleto');
  return {nome,...acc};
 }));
}

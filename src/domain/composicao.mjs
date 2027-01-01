// Composição do valor do serviço: a mesma conta do banco (075), em centavos inteiros e sem ponto flutuante.
export const UNIDADES=['Unidade','Serviço','Hora','Diária','Quilômetro','Metro','Quilograma','Conjunto','Verba','Outras'];
const LIMITE=99999999999;

/** Quantidade digitada ("2,5", "1.234,567" ou "0.5") como texto decimal; nulo se inválida. */
export function lerQuantidade(texto){
 const t=String(texto??'').trim(),m=/^(\d{1,3}(?:\.\d{3})+|\d+),(\d{1,3})$/.exec(t)??/^(\d+)(?:\.(\d{1,3}))?$/.exec(t);
 if(!m)return null;
 const inteiro=m[1].replace(/\./g,''),fracao=(m[2]??'').replace(/0+$/,''),v=inteiro.replace(/^0+(?=\d)/,'')+(fracao?'.'+fracao:'');
 return Number(v)>0&&Number(v)<=999999999?v:null;
}
/** "10,5" → 1050 (centésimos de ponto percentual). Vazio vale zero. */
export function lerPercentual(texto){
 const t=String(texto??'').replace('%','').trim();if(!t)return 0;
 const m=/^(\d{1,3})(?:[,.](\d{1,2}))?$/.exec(t);if(!m)return null;
 const v=Number(m[1])*100+Number((m[2]??'').padEnd(2,'0'));
 return v<=10000?v:null;
}
/** Arredonda n/d com inteiros, meio para cima. */
const dividir=(n,d)=>(n*2n+d)/(d*2n);
function milesimos(quantidade){
 const v=lerQuantidade(String(quantidade));if(v===null)return null;
 const [i,f='']=v.split('.');return BigInt(i)*1000n+BigInt(f.padEnd(3,'0'));
}
export function totalLinha(quantidade,unitario){
 const q=milesimos(quantidade);
 return q===null||unitario===null||unitario===undefined?null:Number(dividir(q*BigInt(unitario),1000n));
}
/** Itens: {quantity, unit_cents, cost_cents}. O desconto é em centavos ('reais') ou centésimos de % ('percent'). */
export function calcular(itens,tipo,valor){
 let subtotal=0,custo=0,semValor=0,semCusto=0,erro=null;
 for(const i of itens){
  if(milesimos(i.quantity)===null){erro='Confira a quantidade dos itens.';continue}
  const linha=totalLinha(i.quantity,i.unit_cents),c=totalLinha(i.quantity,i.cost_cents);
  if(linha===null)semValor++;else subtotal+=linha;
  if(c===null)semCusto++;else custo+=c;
  if(linha>LIMITE||c>LIMITE)erro='Valor acima do limite.';
 }
 if(subtotal>LIMITE)erro='O subtotal passa do limite.';
 const desconto=tipo==='percent'?Number(dividir(BigInt(subtotal)*BigInt(valor),10000n)):valor;
 if(desconto>subtotal)erro='O desconto não pode ser maior que o subtotal.';
 const total=subtotal-Math.min(desconto,subtotal),resultado=total-custo;
 return {subtotal,desconto,total,custo,resultado,margem:total>0?resultado*100/total:null,semValor,semCusto,erro};
}
export const reais=c=>(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}).replace(/\u00a0/g,' ');
export const quantidadeTexto=q=>Number(q).toLocaleString('pt-BR',{maximumFractionDigits:3});

/** O que pode sair em documento do cliente. Lista fechada de campos: custo, observação e categoria nunca entram. */
export function documentoValores(linhas,modo){
 if(modo!=='total'&&modo!=='discriminado')return [];
 const v=c=>c===null||c===undefined?'não informado':reais(c);
 return linhas.map(l=>({ref:l.ref,temValor:l.total_cents!==null&&l.total_cents!==undefined,totalCentavos:l.total_cents??0,
  subtotal:v(l.subtotal_cents),desconto:l.discount_cents>0?reais(l.discount_cents):'',total:v(l.total_cents),
  itens:modo==='discriminado'?(l.items??[]).map(i=>({descricao:i.description,
   detalhe:quantidadeTexto(i.quantity)+' '+i.unit+(i.unit_cents===null||i.unit_cents===undefined?'':' × '+reais(i.unit_cents)),
   total:i.total_cents===null||i.total_cents===undefined?'a definir':reais(i.total_cents)})):[]}));
}

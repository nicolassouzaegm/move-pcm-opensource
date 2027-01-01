import type {Ajustes,Envio,Licitacao,Negocio,PropostaResumo} from './api';

const FUSO='America/Sao_Paulo';
export const dia=(v:string|number|Date)=>new Intl.DateTimeFormat('en-CA',{timeZone:FUSO,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));
export const diasAte=(data:string,hoje:string)=>Math.round((Date.parse(data+'T00:00:00Z')-Date.parse(hoje+'T00:00:00Z'))/86400000);
export const reais=(v:number|null)=>v===null?'Não informado':Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export const dataCurta=(d:string)=>d.slice(0,10).split('-').reverse().join('/');
export const dataHora=(v:string)=>new Date(v).toLocaleString('pt-BR',{timeZone:FUSO,dateStyle:'short',timeStyle:'short'});

export function prazo(encerra:string|null,agora:number){
 if(!encerra)return {texto:'Sem prazo informado',urgente:false,encerrada:false};
 if(Date.parse(encerra)<=agora)return {texto:'Prazo encerrado',urgente:false,encerrada:true};
 const n=diasAte(dia(encerra),dia(agora));
 return {texto:n===0?'Encerra hoje':n===1?'Encerra amanhã':`Faltam ${n} dias`,urgente:n<=5,encerrada:false};
}

/** Licitações que cabem nos ajustes. Distância desconhecida aparece, para não esconder oportunidade. */
export const visiveis=(lista:Licitacao[],a:Ajustes,agora:number)=>lista.filter(l=>l.aberta&&!prazo(l.encerra,agora).encerrada
 &&(a.raio_km===null||l.km===null||l.km<=a.raio_km)&&l.servicos.some(s=>!a.servicos_ocultos.includes(s)));

export const emAberto=(n:Negocio)=>n.etapa!=='ganho'&&n.etapa!=='perdido';

/** O que pede atenção hoje, do mais urgente para o menos. */
/** Conversão por origem. Taxa = ganhos ÷ (ganhos + perdidos); negócios em aberto não entram, e sem encerrados não há taxa. */
export function porOrigem(negocios:Negocio[]){
 const grupos=new Map<string,Negocio[]>();
 for(const n of negocios){const g=grupos.get(n.origem);if(g)g.push(n);else grupos.set(n.origem,[n])}
 return [...grupos].map(([origem,lista])=>{
  const ganhos=lista.filter(n=>n.etapa==='ganho'),perdidos=lista.filter(n=>n.etapa==='perdido').length,encerrados=ganhos.length+perdidos;
  return {origem,total:lista.length,abertos:lista.length-encerrados,ganhos:ganhos.length,perdidos,
   taxa:encerrados?Math.round(ganhos.length*100/encerrados):null,
   valorGanho:ganhos.reduce((t,n)=>t+Math.round(Number(n.valor??0)*100),0)/100};
 }).sort((a,b)=>b.total-a.total||a.origem.localeCompare(b.origem,'pt-BR'));
}
/** Negócios perdidos agrupados pelo motivo informado, do mais frequente para o menos. */
export function porMotivo(negocios:Negocio[]){
 const grupos=new Map<string,{total:number;centavos:number}>();
 for(const n of negocios){
  if(n.etapa!=='perdido')continue;
  const motivo=n.motivo_perda||'Não informado',g=grupos.get(motivo)??{total:0,centavos:0};
  grupos.set(motivo,{total:g.total+1,centavos:g.centavos+Math.round(Number(n.valor??0)*100)});
 }
 return [...grupos].map(([motivo,g])=>({motivo,total:g.total,valor:g.centavos/100})).sort((a,b)=>b.total-a.total||a.motivo.localeCompare(b.motivo,'pt-BR'));
}
export function tarefas(negocios:Negocio[],licitacoes:Licitacao[],agora:number){
 const hoje=dia(agora),porId=new Map(licitacoes.map(l=>[l.id,l]));
 return negocios.filter(emAberto).flatMap(negocio=>{
  const itens:{negocio:Negocio;motivo:string;ordem:number}[]=[];
  const l=negocio.licitacao_id?porId.get(negocio.licitacao_id):undefined;
  // Depois que a proposta foi enviada, o prazo do edital não cobra mais nada.
  if(l&&negocio.etapa==='novo'){
   const p=prazo(l.encerra,agora);
   if(!l.aberta)itens.push({negocio,motivo:'O órgão suspendeu ou cancelou esta licitação',ordem:-1});
   else if(p.encerrada)itens.push({negocio,motivo:'O prazo da licitação encerrou',ordem:-1});
   else if(p.urgente)itens.push({negocio,motivo:'Enviar a proposta: '+p.texto.toLowerCase(),ordem:diasAte(dia(l.encerra!),hoje)});
  }
  if(negocio.proximo_contato&&negocio.proximo_contato<=hoje){
   const n=diasAte(negocio.proximo_contato,hoje);
   itens.push({negocio,motivo:n===0?'Falar com o cliente hoje':`Contato atrasado há ${-n} dia${n===-1?'':'s'}`,ordem:n});
  }
  return itens.sort((a,b)=>a.ordem-b.ordem).slice(0,1);
 }).sort((a,b)=>a.ordem-b.ordem);
}

/** Lê "12.500,90", "12500,90" ou "12500.90". Vazio é sem valor. */
export function lerValor(texto:string):number|null{
 const t=texto.replace(/[R$\s]/g,'');if(!t)return null;
 const n=/^\d{1,3}(\.\d{3})+(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(t)?Number(t.replaceAll('.','').replace(',','.')):/^\d+\.\d{1,2}$/.test(t)?Number(t):NaN;
 if(!Number.isFinite(n))throw Error('Confira o valor. Exemplo: 12.500,00');
 return n;
}

/** Link de conversa no WhatsApp, só para número brasileiro completo com DDD. */
export function whatsapp(telefone:string){
 const n=telefone.replace(/\D/g,'').replace(/^0+/,'');
 const completo=/^55\d{10,11}$/.test(n)?n:/^\d{10,11}$/.test(n)?'55'+n:'';
 return completo?'https://wa.me/'+completo:null;
}

const APROVADAS=['aprovada_internamente','emitida','enviada','aceita','recusada','arquivada'];
/** Em que pé está a proposta. Mesma regra de `isCompleted` e `commercialCode`, em public/propostas/index.html. */
export function situacaoProposta(p:PropostaResumo,hoje:string):'rascunho'|'aberta'|'vencida'|'aceita'|'encerrada'{
 if(!p.number_seq&&!APROVADAS.includes(p.status))return 'rascunho';
 if(p.status==='aceita')return 'aceita';
 if(p.status==='recusada'||p.status==='arquivada')return 'encerrada';
 const n=Number(p.validade);
 return p.number_seq&&p.data&&/^\d{4}-\d{2}-\d{2}$/.test(p.data)&&Number.isInteger(n)&&n>=1&&n<=3650&&diasAte(p.data,hoje)+n<0?'vencida':'aberta';
}

/** Dias depois do envio em que vale procurar o cliente. */
export const RETORNOS=[3,7,15];
/** Propostas enviadas e ainda sem resposta. Aceita, recusada ou arquivada sai da lista. Sem registro do envio, não entra. */
export function retornos(propostas:PropostaResumo[],envios:Envio[],hoje:string,prazos:number[]=RETORNOS){
 const enviada=new Map<string,string>();
 for(const e of envios){const d=dia(e.created_at);if(d>(enviada.get(e.proposal_id)??''))enviada.set(e.proposal_id,d)}
 return propostas.flatMap(p=>{
  const em=p.status==='enviada'?enviada.get(p.id):undefined;
  if(!em)return [];
  const dias=diasAte(hoje,em),retorno=prazos.filter(n=>dias>=n).length;
  return retorno?[{id:p.id,cliente:p.cliente||'Cliente não informado',titulo:p.titulo||'Proposta',dias,retorno,enviada:em}]:[];
 }).sort((a,b)=>b.dias-a.dias);
}

/** Valor das propostas: o que é pago uma vez e o que é mensal não se somam. Hora técnica e eventual ficam de fora, como no PDF. */
export function valorPropostas(lista:PropostaResumo[]){
 const soma=(tipo:string)=>lista.flatMap(p=>p.servicos??[]).filter(s=>s.type===tipo).reduce((t,s)=>t+(Number(s.price)||0)*(Number(s.qty)||0),0);
 const avulso=soma('avulso'),mensal=soma('mensal');
 return [(avulso||!mensal)&&reais(avulso),mensal&&reais(mensal)+' por mês'].filter(Boolean).join(' + ');
}

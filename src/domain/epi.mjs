// Regras de tela da gestão de EPI: rótulos, saldos e relatórios. O banco é quem valida e grava.
export const MOTIVOS=['Admissão','Primeira entrega','Substituição por desgaste','Substituição por dano','Perda','Vencimento','Necessidade operacional','Uso temporário','Outros'];
export const CATEGORIAS=['Cabeça','Olhos e face','Auditiva','Respiratória','Membros superiores','Membros inferiores','Tronco e corpo','Proteção contra quedas','Outros'];
export const CONDICOES={bom:'Aparentemente em bom estado',desgaste:'Com desgaste',danificado:'Danificado',higienizacao:'Necessita higienização',inspecao:'Necessita inspeção'};
/** 'perda' só existe quando a gestão registra a baixa: o colaborador não a escolhe. */
export const nomeCondicao=c=>c==='perda'?'Perda ou extravio':CONDICOES[c];
export const DESTINOS={available:'Disponível',cleaning:'Aguardando higienização',inspection:'Aguardando inspeção',maintenance:'Aguardando manutenção',segregated:'Segregado',discarded:'Descartado'};
export const SITUACOES={...DESTINOS,reserved:'Reservado para entrega',with_employee:'Com funcionário',return_pending:'Devolução pendente',consumed:'Entregue sem devolução'};
export const STATUS={requested:'Aguardando entrega',waiting_stock:'Aguardando estoque',delivered:'Aguardando assinatura',disputed:'Divergência informada',received:'Recebido e assinado',cancelled:'Cancelado'};
export const MOVIMENTOS={entrada:'Entrada',entrada_na_entrega:'Entrada registrada na entrega',ajuste:'Ajuste',entrega:'Entrega',recebimento:'Recebimento assinado',divergencia_recebimento:'Colaborador informou divergência',reenvio:'Entrega reenviada',cancelamento:'Entrega cancelada',devolucao_solicitada:'Devolução pedida',devolucao_confirmada:'Devolução confirmada',devolucao_recusada:'Devolução recusada',devolucao_divergente:'Divergência na devolução',devolucao_pela_gestao:'Devolução registrada pela gestão',perda:'Perda registrada pela gestão',liberacao:'Liberação',descarte:'Descarte',higienizacao:'Envio à higienização',inspecao:'Envio à inspeção',manutencao:'Envio à manutenção',segregacao:'Segregação'};

/** Para onde a peça pode ir a partir de cada situação (o banco confere de novo). */
export function destinosDe(situacao,exigeInspecao){
 const todos={available:['cleaning','inspection','maintenance','segregated','discarded'],cleaning:['available','inspection','maintenance','segregated','discarded'],inspection:['available','cleaning','maintenance','segregated','discarded'],maintenance:['available','cleaning','inspection','segregated','discarded'],segregated:['cleaning','inspection','maintenance','discarded']}[situacao]??[];
 return todos.filter(d=>d!=='available'||!exigeInspecao||situacao==='inspection');
}
/** Na confirmação da devolução: o que pode voltar direto a disponível. */
export const destinosDaDevolucao=(condicao,exigeInspecao)=>Object.keys(DESTINOS).filter(d=>d!=='available'||(!exigeInspecao&&(condicao==='bom'||condicao==='desgaste')));
export const destinoSugerido=(condicao,exigeInspecao)=>condicao==='higienizacao'?'cleaning':condicao==='danificado'?'segregated':exigeInspecao||condicao==='inspecao'?'inspection':'available';

/** Quanto da entrega ainda está sob responsabilidade da pessoa. Só o que voltou confirmado sai. */
export const comPessoa=p=>p.status==='received'&&p.returnable!==false?(p.quantity??1)-(p.returned_qty??0):0;

/**
 * Saldo por item. O que está fora (reservado, com funcionário, devolução pendente) sai das entregas;
 * o que está na empresa sai dos saldos e das unidades identificadas. Nada entra duas vezes.
 */
export function resumoEstoque(catalogo,saldos,unidades,pedidos,devolucoes){
 const zero=()=>({available:0,reserved:0,with_employee:0,return_pending:0,cleaning:0,inspection:0,maintenance:0,segregated:0,discarded:0});
 const mapa=new Map(catalogo.map(c=>[c.id,zero()]));
 const soma=(id,s,q)=>{const l=mapa.get(id);if(l&&s in l)l[s]+=q};
 for(const s of saldos)soma(s.catalog_id,s.state,s.quantity);
 for(const u of unidades)if(!['reserved','with_employee','return_pending'].includes(u.state))soma(u.catalog_id,u.state,1);
 const pendentes=new Map(devolucoes.filter(d=>d.status==='pending').map(d=>[d.request_id,d.quantity]));
 for(const p of pedidos){
  if(p.status==='delivered'||p.status==='disputed')soma(p.catalog_id,'reserved',p.quantity??1);
  const fora=comPessoa(p),dev=Math.min(fora,pendentes.get(p.id)??0);
  soma(p.catalog_id,'return_pending',dev);soma(p.catalog_id,'with_employee',fora-dev);
 }
 return catalogo.map(item=>{const n=mapa.get(item.id);const {discarded,...controle}=n;return {item,...n,total:Object.values(controle).reduce((a,b)=>a+b,0)}});
}
const celula=v=>{const t=String(v??'');return '"'+(/^[=+\-@\t\r]/.test(t)?"'"+t:t).replaceAll('"','""')+'"'};
/** CSV do histórico (relatório do sistema eletrônico). */
export const csv=linhas=>'\ufeff'+linhas.map(l=>l.map(celula).join(';')).join('\r\n');

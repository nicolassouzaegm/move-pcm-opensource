// Ferramentas: situação, o que se pode registrar e o termo que falta aceitar. As regras de verdade estão no banco (042).
import {somarDias} from './calendario.mjs';

export const CONDICOES={boa:'Boa',desgastada:'Desgastada',danificada:'Danificada'};
export const MOVIMENTOS={entrega:'Entrega',transferencia:'Transferência',devolucao:'Devolução',perda:'Perda',recuperacao:'Recuperação'};

/** Está com uma pessoa ou com uma equipe. */
export const comAlguem=t=>!!(t.holder_id||t.team_id);
export const movimentosPossiveis=t=>!t.active?[]:t.lost?['recuperacao']:comAlguem(t)?['devolucao','transferencia','perda']:['entrega','perda'];
/** Quem recebe: só entrega e transferência têm destino. */
export const temDestino=tipo=>tipo==='entrega'||tipo==='transferencia';

/** 'vencida', 'vencendo' (até 30 dias) ou '' quando em dia ou sem calibração. */
export const calibracao=(t,hoje)=>!t.active||!t.calibration_due?'':t.calibration_due<hoje?'vencida':t.calibration_due<=somarDias(hoje,30)?'vencendo':'';

/** A última movimentação de cada ferramenta. */
export function ultimas(movimentos){
 const m=new Map();
 for(const x of movimentos){const a=m.get(x.tool_id);if(!a||x.id>a.id)m.set(x.tool_id,x)}
 return m;
}
/** Entrega ou transferência que ainda vale e que a pessoa não aceitou. */
export const termoPendente=ultima=>ultima&&(ultima.to_id||ultima.to_team)&&!ultima.accepted_at?ultima:null;

export function filtrar(ferramentas,{termo='',situacao=''},nomes,hoje,movimentos){
 const t=termo.trim().toLocaleLowerCase('pt-BR'),ult=ultimas(movimentos);
 return ferramentas.filter(f=>(!t||[f.code,f.name,f.serial_number,nomes.get(f.holder_id),nomes.get(f.team_id)].join(' ').toLocaleLowerCase('pt-BR').includes(t))&&
  (situacao===''?f.active:situacao==='baixada'?!f.active:f.active&&(
   situacao==='estoque'?!comAlguem(f)&&!f.lost:situacao==='entregue'?comAlguem(f)&&!f.lost:situacao==='perdida'?f.lost:
   situacao==='termo'?!!termoPendente(ult.get(f.id)):calibracao(f,hoje)!==''))
 ).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')||a.code.localeCompare(b.code));
}


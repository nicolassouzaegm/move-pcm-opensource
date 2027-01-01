// Segurança do trabalho: situação de cada registro e o dossiê em planilha. As regras de verdade estão no banco (043).
import {somarDias} from './calendario.mjs';

export const TIPOS={epi:'Entrega de EPI',treinamento:'Treinamento',autorizacao:'Autorização',aso:'ASO'};
export const SITUACOES={vencido:'Vencido',vencendo:'Vence em 30 dias',valido:'Em dia',sem:'Sem validade',substituido:'Renovado',anulado:'Anulado'};

/** Um registro mais novo da mesma pessoa, tipo e nome substitui o anterior: não se cobra o que já foi renovado. */
export function classificar(registros,hoje){
 const chave=r=>r.profile_id+'|'+r.kind+'|'+r.title.trim().toLocaleLowerCase('pt-BR');
 const atual=new Map();
 for(const r of registros){if(r.voided_at)continue;const a=atual.get(chave(r));if(!a||r.issued_on>a.issued_on||(r.issued_on===a.issued_on&&r.id>a.id))atual.set(chave(r),r)}
 return registros.map(r=>({...r,situacao:r.voided_at?'anulado':atual.get(chave(r)).id!==r.id?'substituido':!r.expires_on?'sem':r.expires_on<hoje?'vencido':r.expires_on<=somarDias(hoje,30)?'vencendo':'valido'}));
}
/** Falta a própria pessoa confirmar o recebimento. */
export const porConfirmar=r=>!r.acknowledged_at&&!r.voided_at&&r.situacao!=='substituido';

const PESO={vencido:0,vencendo:1,valido:2,sem:3,substituido:4,anulado:5};
export function filtrar(registros,{pessoa='',tipo='',situacao=''},nomes){
 return registros.filter(r=>(!pessoa||r.profile_id===pessoa)&&(!tipo||r.kind===tipo)&&
  (situacao===''?true:situacao==='confirmar'?porConfirmar(r):r.situacao===situacao))
  .sort((a,b)=>PESO[a.situacao]-PESO[b.situacao]||String(a.expires_on??'9999').localeCompare(String(b.expires_on??'9999'))||String(nomes.get(a.profile_id)).localeCompare(String(nomes.get(b.profile_id)),'pt-BR')||b.id-a.id);
}

const br=d=>d?d.split('-').reverse().join('/'):'';
/** CSV para Excel em português. Texto que começa como fórmula é neutralizado. */
export function dossie(registros,nomes){
 const celula=v=>{let t=String(v??'').replace(/\r?\n/g,' ');if(/^\s*[=+\-@\t]/.test(t))t="'"+t;return '"'+t.replaceAll('"','""')+'"'};
 return '\uFEFF'+[['Pessoa','Tipo','Descrição','Data','Validade','Referência','Situação','Confirmado pela pessoa','Observação'],
  ...registros.map(r=>[nomes.get(r.profile_id)??'Não identificada',TIPOS[r.kind],r.title,br(r.issued_on),br(r.expires_on),r.reference,SITUACOES[r.situacao]+(r.void_reason?': '+r.void_reason:''),r.acknowledged_at?'Sim':'Não',r.note])]
  .map(l=>l.map(celula).join(';')).join('\r\n');
}

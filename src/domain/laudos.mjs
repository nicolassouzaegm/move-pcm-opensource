// Vencendo: nos 30 dias antes do vencimento (e no próprio dia). Vencido: depois da data ou sem data.
export function laudoStatus(dueOn,today){if(!dueOn||today>dueOn)return 'late';return (Date.parse(dueOn+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000<=30?'wait':'ok'}
// Em Vendas, vencido há mais de 90 dias sai do controle. Sem data continua, para ser completado.
export const laudoNoControle=(dueOn,today)=>!dueOn||(Date.parse(today+'T00:00:00Z')-Date.parse(dueOn+'T00:00:00Z'))/86400000<=90;
export const laudoLabels={late:'Vencido',wait:'Vencendo',ok:'Em dia'};
// Soma meses a uma data civil sem estourar o fim do mês (31/08 + 6 meses = 28/02).
export function addMonths(date,months){const [y,m,d]=date.split('-').map(Number);const last=new Date(Date.UTC(y,m-1+months+1,0)).getUTCDate();return new Date(Date.UTC(y,m-1+months,Math.min(d,last))).toISOString().slice(0,10)}
// Primeiro os vencidos e vencendo, pela data de vencimento.
export const byDue=(a,b)=>String(a.due_on??'').localeCompare(String(b.due_on??''))||a.client_name.localeCompare(b.client_name,'pt-BR')||a.service.localeCompare(b.service,'pt-BR');
// Etapas de aviso ao cliente: 60, 30 e 7 dias antes, e depois de vencido. Sem data não há aviso.
export const noticeLabels={late:'Vencido','7':'Até 7 dias','30':'Até 30 dias','60':'Até 60 dias'};
export function noticeStage(dueOn,today){if(!dueOn)return null;const days=(Date.parse(dueOn+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000;return days<0?'late':days<=7?'7':days<=30?'30':days<=60?'60':null}
export const noticeKey=(id,dueOn,stage)=>id+'|'+dueOn+'|'+stage;
// Laudos que pedem aviso agora: ainda não avisados nesta etapa. Os com dúvida em aberto vão separados.
export function pendingNotices(rows,done,today){
 const ready=[],review=[];
 for(const row of rows){const stage=noticeStage(row.due_on,today);if(!stage||done.has(noticeKey(row.id,row.due_on,stage)))continue;(row.review_note?review:ready).push({...row,stage})}
 return {ready,review};
}
const br=d=>d.split('-').reverse().join('/');
export function noticeMessage(rows){
 const late=rows.filter(r=>r.stage==='late'),next=rows.filter(r=>r.stage!=='late');
 const list=(title,items)=>items.length?[title,...items.map(r=>'• '+r.service+': '+br(r.due_on)),'']:[];
 return ['Olá, tudo bem? Aqui é da Acme Elevadores.','',...list('Laudos que vão vencer:',next),...list('Laudos já vencidos:',late),'Podemos agendar a renovação? Se já tiver sido feita, é só nos avisar.'].join('\n');
}
// Celular antigo com 8 dígitos ganha o 9. Telefone fixo nem sempre tem WhatsApp.
export function whatsappNumber(phone){
 let n=String(phone??'').split(/[;,/]/)[0].replace(/\D/g,'').replace(/^0+/,'');if(n.length>11&&n.startsWith('55'))n=n.slice(2);
 if(n.length===10&&/[6-9]/.test(n[2]))n=n.slice(0,2)+'9'+n.slice(2);
 return n.length===10||n.length===11?{number:'55'+n,landline:n.length===10}:null;
}

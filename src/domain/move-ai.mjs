// MOVE AI: números da central gerencial, só leitura. Reaproveita as regras já usadas no painel da Manutenção.
import {isTestEquipment,isTestVisit,groupPreventives,encerrarAtendidas,lastWeek} from './indicators.mjs';
import {laudoStatus,laudoNoControle} from './laudos.mjs';

export const civilDate=v=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));
export const canAccessMoveAi=p=>!!p&&p.active===true&&p.role==='admin';
export const isDenied=e=>e?.code==='42501'||/acesso restrito|permission denied/i.test(String(e?.message??''));
const daysFrom=(date,today)=>(Date.parse(date+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000;
const lists=['clients','equipment','contracts','cycles','occurrences','visits','pending','downtime'];

export function operationalSummary(s){
 // Resposta incompleta é erro: nunca vira zero na tela.
 if(!s||!Number.isFinite(Date.parse(s.as_of))||lists.some(k=>!Array.isArray(s[k])))throw Error('Resposta incompleta da consulta gerencial');
 const today=civilDate(s.as_of);
 const names=new Map(s.clients.map(c=>[c.id,c.name]));
 const real=new Map(s.equipment.filter(e=>e.active&&!isTestEquipment(e)).map(e=>[e.id,e]));
 const label=id=>{const e=real.get(id);return e?[names.get(e.client_id),e.name,e.asset_code].filter(Boolean).join(' — '):'Equipamento não localizado'};
 const active=[...real.values()].filter(e=>e.installation_status!=='dismantled'&&e.installation_status!=='inactive');
 const visits=new Map(s.visits.filter(v=>v.status==='finalized').map(v=>[v.id,v]));
 const lastVisit=new Map();
 for(const v of visits.values()){const o=lastVisit.get(v.equipment_id);if(!o||String(v.ended_at).localeCompare(String(o.ended_at))>0)lastVisit.set(v.equipment_id,v)}
 // Último atendimento de homologação deixa a condição "não confirmada", como no painel.
 const state=e=>{const v=lastVisit.get(e.id);return v&&isTestVisit(v)?'unknown':e.operational_status};

 // Só ciclos abertos. Item = atividade do plano; preventiva = um equipamento em um mês.
 const cycles=new Map(s.cycles.filter(c=>!c.ended_at&&real.has(c.equipment_id)).map(c=>[c.id,c]));
 const occurrences=s.occurrences.filter(o=>cycles.has(o.cycle_id));
 const groups=groupPreventives(occurrences,id=>cycles.get(id)?.equipment_id);
 const bucket=match=>{
  const rows=groups.filter(g=>g.status==='open'&&match(g.due_on)).sort((a,b)=>a.due_on.localeCompare(b.due_on));
  return {preventives:rows.length,items:encerrarAtendidas(occurrences).filter(o=>o.status==='open'&&match(o.due_on)).length,
   rows:rows.map(g=>({id:g.id,text:label(cycles.get(g.cycle_id).equipment_id),date:g.due_on}))};
 };

 const open=s.pending.filter(p=>{const v=visits.get(p.origin_visit_id);return p.status!=='resolved'&&real.has(p.equipment_id)&&!!v&&!isTestVisit(v)});
 const pendingRow=p=>({id:p.id,text:label(p.equipment_id)+' · '+p.description,date:civilDate(p.opened_at)});

 const stopped=[...real.values()].filter(e=>state(e)==='stopped').map(e=>{
  const event=s.downtime.find(d=>d.equipment_id===e.id&&!d.ended_at&&visits.has(d.opening_visit_id)&&!isTestVisit(visits.get(d.opening_visit_id)));
  return {id:e.id,text:label(e.id),date:event?civilDate(event.started_at):null};
 });

 const contracts=s.contracts.filter(c=>c.active&&c.ends_on&&real.has(c.equipment_id)&&daysFrom(c.ends_on,today)<=30).sort((a,b)=>a.ends_on.localeCompare(b.ends_on)).map(c=>({id:c.id,text:label(c.equipment_id),date:c.ends_on}));

 return {today,asOf:s.as_of,
  equipment:{active:active.length,unconfirmed:active.filter(e=>state(e)==='unknown').length,rows:active.map(e=>({id:e.id,text:label(e.id),date:null})),unconfirmedRows:active.filter(e=>state(e)==='unknown').map(e=>({id:e.id,text:label(e.id),date:null}))},
  overdue:bucket(due=>due<today),
  nextDays:bucket(due=>lastWeek(due,today)),
  // safety_blocking nulo é "não classificada", nunca "não bloqueia".
  pending:{total:open.length,blocking:open.filter(p=>p.safety_blocking===true).map(pendingRow),unclassified:open.filter(p=>p.safety_blocking==null).length,rows:open.map(pendingRow)},
  stopped,
  contracts:{expired:contracts.filter(c=>c.date<today),expiring:contracts.filter(c=>c.date>=today),anniversaries:anniversaries(s.contracts,real,today,label)}};
}

// Contratos ativos que completam mais um ano nos próximos 60 dias: hora de conferir o reajuste. Não calcula valor nem índice.
function anniversaries(contracts,real,today,label){
 const rows=[];
 for(const c of contracts){
  if(!c.active||!c.starts_on||!real.has(c.equipment_id))continue;
  const inicio=new Date(c.starts_on+'T00:00:00Z'),ano=Number(today.slice(0,4));
  for(const y of [ano,ano+1]){
   // 29/02 vira 28/02 nos anos comuns.
   const d=new Date(Date.UTC(y,inicio.getUTCMonth(),inicio.getUTCDate()));
   if(d.getUTCMonth()!==inicio.getUTCMonth())d.setUTCDate(0);
   const date=d.toISOString().slice(0,10);
   if(y<=inicio.getUTCFullYear()||date<today)continue;
   if(daysFrom(date,today)<=60&&(!c.ends_on||c.ends_on>=date))rows.push({id:c.id,text:label(c.equipment_id),date});
   break;
  }
 }
 return rows.sort((a,b)=>a.date.localeCompare(b.date));
}

// includeSales: laudos de outros clientes seguem a permissão e o corte de 90 dias de Vendas.
export function laudoSummary(rows,today,includeSales){
 const inScope=rows.filter(l=>l.hotel||(includeSales&&laudoNoControle(l.due_on,today)));
 const of=status=>inScope.filter(l=>laudoStatus(l.due_on,today)===status).sort((a,b)=>String(a.due_on??'').localeCompare(String(b.due_on??'')))
  .map(l=>({id:l.id,text:l.client_name+' · '+l.service+(l.hotel?' (hotel)':''),date:l.due_on}));
 return {total:inScope.length,late:of('late'),wait:of('wait')};
}

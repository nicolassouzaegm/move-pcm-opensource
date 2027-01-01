// Indicadores operacionais observados pelo PCM, sem inferir horímetro.
const H=3600000;
const ts=v=>v==null?NaN:Date.parse(v);
const good=v=>['running','running_pending'].includes(v);
const operational=v=>good(v)||v==='stopped';
const testUsers=new Set(['0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002']);
export const isTestVisit=v=>testUsers.has(v.technician_id);
export const isTestEquipment=e=>String(e.auvo_id??'').startsWith('PCM-TEST-');
const preventive=v=>['Manutenção Preventiva mensal','Manutenção Preventiva avulsa'].includes(v.service_name);
function union(ranges){
 const sorted=ranges.filter(([a,b])=>Number.isFinite(a)&&Number.isFinite(b)&&b>a).sort((a,b)=>a[0]-b[0]);
 const out=[];for(const [a,b] of sorted){const last=out.at(-1);if(last&&a<=last[1])last[1]=Math.max(b,last[1]);else out.push([a,b]);}return out;
}
function intersect(a,b){const out=[];for(const [s,f] of a)for(const [x,y] of b){const l=Math.max(s,x),r=Math.min(f,y);if(r>l)out.push([l,r]);}return union(out)}
const hours=r=>union(r).reduce((n,[a,b])=>n+(b-a)/H,0);
export function equipmentMetrics(e,visits,events,from,to,includeTest=false){
 const a=ts(from),b=ts(to);if(!(b>a))throw Error('Período inválido');
 const all=visits.filter(v=>v.equipment_id===e.id&&v.status==='finalized').sort((x,y)=>ts(x.ended_at)-ts(y.ended_at)||String(x.id).localeCompare(String(y.id)));
 const byId=new Map(all.map(v=>[v.id,v]));
 const ranges=[];let start=null,dismantled=false;
 // A exposição começa somente no fim de um atendimento operacional real.
 // Desmontagem ou teste interrompe a continuidade; montagem real reabre.
 for(const v of all){const end=ts(v.ended_at);
  if(!includeTest&&isTestVisit(v)){if(start!==null)ranges.push([start,Math.min(end,ts(v.started_at))]);start=null;continue}
  if(v.service_name==='Desmontagem'){if(start!==null)ranges.push([start,Math.min(end,ts(v.started_at))]);start=null;dismantled=true;continue}
  if(v.service_name==='Instalação'){if(start!==null)ranges.push([start,Math.min(end,ts(v.started_at))]);start=operational(v.final_state)?end:null;dismantled=false;continue}
  if(!dismantled&&start===null&&operational(v.final_state))start=end;
 }
 if(start!==null&&e.active&&e.installation_status!=='dismantled'&&e.installation_status!=='inactive')ranges.push([start,b]);
 const observed=intersect(union(ranges),[[a,b]]);
 const real=all.filter(v=>includeTest||!isTestVisit(v));
 const planned=intersect(observed,union(real.filter(v=>preventive(v)||v.service_name==='Ascensão').map(v=>[ts(v.started_at),ts(v.ended_at)])));
 const relevant=events.filter(d=>d.equipment_id===e.id).filter(d=>{const origin=byId.get(d.opening_visit_id);return origin&&(includeTest||!isTestVisit(origin))});
 const interruptions=[];let count=0;let repairCount=0,repairHours=0;let incomplete=0;
 for(const d of relevant){const s=ts(d.started_at);const close=byId.get(d.closing_visit_id);const validClose=close&&(includeTest||!isTestVisit(close));const f=Number.isFinite(ts(d.ended_at))?ts(d.ended_at):b;if(f<s||s>=b||f<a)continue;
  interruptions.push([s,f]);if(s>=a&&observed.some(([x,y])=>s>=x&&s<y))count++;
  if(validClose&&good(close.final_state)&&close.service_name!=='Desmontagem'&&f>=a&&f<b){
   // Indisponibilidade não é tempo ativo de reparo. Só usar duração explicitamente registrada.
   const minutes=d.repair_duration_minutes;
   if(Number.isFinite(minutes)&&minutes>0&&minutes<=(f-s)/60000){repairCount++;repairHours+=minutes/60}else incomplete++;
  }else if(!validClose||f>=b)incomplete++;
 }
 const observedHours=hours(observed),unplannedHours=hours(intersect(observed,union(interruptions)));
 const plannedHours=Math.max(0,hours(planned)-hours(intersect(planned,union(interruptions))));
 const eligibleHours=Math.max(0,observedHours-plannedHours),operatingHours=Math.max(0,eligibleHours-unplannedHours);
 return {observedHours,plannedHours,eligibleHours,operatingHours,unplannedHours,recordedDowntimeHours:hours(intersect(union(interruptions),[[a,b]])),failures:count,repairCount,repairHours,incomplete,availability:eligibleHours>0?100*operatingHours/eligibleHours:null,mttr:repairCount?repairHours/repairCount:null,mtbf:count&&eligibleHours>0?operatingHours/count:null};
}
export function totalMetrics(rows){
 const sums={observedHours:0,plannedHours:0,eligibleHours:0,operatingHours:0,unplannedHours:0,recordedDowntimeHours:0,failures:0,repairCount:0,repairHours:0,incomplete:0};
 for(const r of rows)for(const k of Object.keys(sums))sums[k]+=r[k];
 return {...sums,availability:sums.eligibleHours>0?100*sums.operatingHours/sums.eligibleHours:null,mttr:sums.repairCount?sums.repairHours/sums.repairCount:null,mtbf:sums.failures&&sums.eligibleHours>0?sums.operatingHours/sums.failures:null};
}
export function laborByTechnician(visits,from,to,includeTest=false){
 const a=ts(from),b=ts(to),map=new Map();
 for(const v of visits){if(v.status!=='finalized'||(!includeTest&&isTestVisit(v)))continue;const s=ts(v.started_at),f=ts(v.ended_at);const h=Math.max(0,Math.min(f,b)-Math.max(s,a))/H;if(!h)continue;
 const row=map.get(v.technician_id)??{id:v.technician_id,hours:0,visits:0};row.hours+=h;row.visits++;map.set(row.id,row)}
 return [...map.values()].sort((x,y)=>y.hours-x.hours);
}
// Preventiva realizada encerra o mês mesmo com item não feito: o item segue 'open' no banco (volta na próxima),
// mas aqui vira 'carried' para não contar como preventiva pendente. A prova da visita é um item concluído por ela,
// que todo perfil pode ler (a tabela de visitas o técnico só lê as próprias).
export function encerrarAtendidas(occurrences){
 const mes=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date(d)).slice(0,7);
 const feitas=occurrences.filter(o=>o.status==='completed'&&o.completed_visit_id&&o.completed_at)
  .map(o=>({ciclo:o.cycle_id,mes:mes(o.completed_at),visita:o.completed_visit_id,em:o.completed_at})).sort((a,b)=>a.mes.localeCompare(b.mes));
 return occurrences.map(o=>{
  const f=o.status==='open'&&feitas.find(x=>x.ciclo===o.cycle_id&&x.mes>=o.competence.slice(0,7));
  return f?{...o,status:'carried',carried_visit_id:f.visita,carried_at:f.em}:o;
 });
}
// Uma preventiva = um equipamento em um mês; as atividades do plano são o checklist dela.
export function groupPreventives(occurrences,equipmentOf){
 const groups=new Map();
 for(const o of encerrarAtendidas(occurrences)){if(o.status==='cycle_closed')continue;const key=(equipmentOf(o.cycle_id)??o.cycle_id)+'|'+o.competence.slice(0,7);const list=groups.get(key);if(list)list.push(o);else groups.set(key,[o])}
 return [...groups.values()].map(list=>{
  const open=list.filter(o=>o.status==='open').sort((a,b)=>String(a.due_on).localeCompare(String(b.due_on))),done=list.filter(o=>o.status==='completed'),carried=list.filter(o=>o.status==='carried');
  const base=open[0]??done[0]??carried[0];
  const unique=(k,extra=[])=>[...new Set([...done.map(o=>o[k]),...extra].filter(Boolean))];
  return {...base,item_id:null,status:open.length?'open':'completed',completed_at:open.length?null:[...done.map(o=>o.completed_at),...carried.map(o=>o.carried_at)].filter(Boolean).sort().at(-1)??null,total:list.length,done:done.length,visit_ids:unique('completed_visit_id',carried.map(o=>o.carried_visit_id)),history_ids:unique('completed_historical_id')};
 });
}
// Última semana do mês do vencimento (7 dias, incluindo o último).
export const lastWeek=(dueOn,today)=>{const d=(Date.parse(dueOn+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000;return d>=0&&d<=6};
// Data civil da última preventiva do equipamento; uma montagem posterior reinicia a contagem.
export function lastPreventive(equipmentId,visits,history){
 const civil=v=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));
 const mine=visits.filter(v=>v.equipment_id===equipmentId&&v.status==='finalized');
 const installed=mine.filter(v=>v.service_name==='Instalação').map(v=>civil(v.ended_at)).sort().at(-1)??'';
 const dates=[...mine.filter(v=>v.service_name==='Manutenção Preventiva mensal').map(v=>civil(v.ended_at)),...(history??[]).filter(a=>a.equipmentIds?.includes(equipmentId)&&a.activities?.includes('Manutenção Preventiva mensal')).map(a=>a.date)];
 return dates.filter(d=>d>=installed).sort().at(-1)??null;
}
export function preventiveSummary(occurrences,today,month){
 const rows=occurrences.filter(o=>o.competence.slice(0,7)===month&&o.status!=='cycle_closed');
 const completed=rows.filter(o=>o.status==='completed');
 return {scheduled:rows.length,completed:completed.length,onTime:completed.filter(o=>o.completed_at&&new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(o.completed_at))<=o.due_on).length,open:rows.filter(o=>o.status==='open'&&o.due_on>=today).length,overdue:rows.filter(o=>o.status==='open'&&o.due_on<today).length,backlog:occurrences.filter(o=>o.status==='open'&&o.due_on<today).length,completion:rows.length?100*completed.length/rows.length:null};
}

export const availabilityFromMeans=(mtbf,mttr)=>mtbf!==null&&mttr!==null&&mtbf>=0&&mttr>=0&&mtbf+mttr>0?100*mtbf/(mtbf+mttr):null;
const average=a=>a.length?a.reduce((s,n)=>s+n,0)/a.length:null;
const percent=(n,d)=>d?100*n/d:null;
const code=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
export function advancedIndicators(cases,visits,from,to){
 const a=ts(from),b=ts(to);if(!(b>a))throw Error('Período inválido');
 const byId=new Map(visits.filter(v=>v.status==='finalized').map(v=>[v.id,v]));
 const rows=cases.filter(c=>ts(c.received_at)<b).map(c=>{const received=ts(c.received_at),linked=(c.visit_ids??[]).map(id=>byId.get(id)).filter(v=>v&&ts(v.ended_at)<=b).sort((x,y)=>ts(x.started_at)-ts(y.started_at));const close=linked.find(v=>v.id===c.resolved_visit_id);return {...c,received,linked,closed:close?ts(close.ended_at):null,response:linked.length?(ts(linked[0].started_at)-received)/60000:null,resolution:close?(ts(close.ended_at)-received)/60000:null}});
 const cohort=rows.filter(r=>r.received>=a),closed=cohort.filter(r=>r.closed!==null);
 const recurring=cohort.filter(r=>rows.some(x=>x.id!==r.id&&x.equipment_id===r.equipment_id&&code(x.failure_code)===code(r.failure_code)&&x.subsystem===r.subsystem&&x.closed!==null&&x.closed<=r.received&&r.received-x.closed<=30*24*H));
 const sla=(target,actual)=>{const applicable=cohort.filter(r=>Number.isFinite(r[target])&&r[target]>0);const evaluable=applicable.filter(r=>r[actual]!==null||(b-r.received)/60000>r[target]);const met=evaluable.filter(r=>r[actual]!==null&&r[actual]<=r[target]).length;return {met,evaluated:evaluable.length,pending:applicable.length-evaluable.length,percent:percent(met,evaluable.length)}};
 const counts=new Map();for(const r of cohort)counts.set(r.subsystem,(counts.get(r.subsystem)??0)+1);
 let cumulative=0;const pareto=[...counts].sort((x,y)=>y[1]-x[1]||x[0].localeCompare(y[0])).map(([subsystem,count])=>{cumulative+=count;return {subsystem,count,percent:percent(count,cohort.length),cumulative:percent(cumulative,cohort.length)}});
 const period=visits.filter(v=>v.status==='finalized'&&ts(v.started_at)>=a&&ts(v.started_at)<b);const prev=period.filter(preventive).length,corr=period.filter(v=>v.service_name==='Manutenção Corretiva').length;
 const firstFix=closed.filter(r=>r.linked.length===1).length;
 return {preventive:prev,corrective:corr,other:period.length-prev-corr,preventivePercent:percent(prev,prev+corr),correctivePercent:percent(corr,prev+corr),cases:cohort.length,closed:closed.length,firstFix,ftfr:percent(firstFix,closed.length),recurring:recurring.length,recurrence:percent(recurring.length,cohort.length),responseMinutes:average(cohort.filter(r=>r.response!==null).map(r=>r.response)),responseCount:cohort.filter(r=>r.response!==null).length,responseSla:sla('response_target_minutes','response'),resolutionSla:sla('resolution_target_minutes','resolution'),pareto,linkedCorrectives:period.filter(v=>v.service_name==='Manutenção Corretiva'&&rows.some(r=>r.linked.some(x=>x.id===v.id))).length};
}

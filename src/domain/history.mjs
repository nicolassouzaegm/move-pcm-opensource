// Histórico importado do Auvo. Um atendimento conta uma vez, mesmo com vários
// equipamentos ou atividades. Nada aqui infere horários, reparo ou paradas ausentes.
const H=3600000;
const ts=v=>v==null?NaN:Date.parse(v);
export const PREVENTIVE=['Manutenção Preventiva mensal','Manutenção Preventiva avulsa'];
export const CORRECTIVE='Manutenção Corretiva';
export function normalizeHistory(rows,serviceTypes){
 const names=new Map(serviceTypes.map(s=>[s.id,s.name]));
 return rows.map(r=>({id:r.id,auvoId:r.auvo_task_id,clientId:r.client_id,clientName:r.clients?.name??'Cliente',date:r.attendance_date,
  startedAt:r.started_at,endedAt:r.ended_at,kind:r.kind,situation:r.situation,description:r.description,fault:r.fault_description,
  initialState:r.initial_state,finalState:r.final_state,downtimeStart:r.downtime_started_at,downtimeEnd:r.downtime_ended_at,
  pending:r.pending_description,partsUsed:r.parts_used,partsRequired:r.parts_required,
  equipmentIds:(r.historical_attendance_equipment??[]).map(x=>x.equipment_id),
  executorIds:(r.historical_attendance_executors??[]).map(x=>x.profile_id),
  activityIds:(r.historical_attendance_activities??[]).map(x=>x.service_type_id),
  activities:(r.historical_attendance_activities??[]).map(x=>names.get(x.service_type_id)??'Atividade')}));
}
export const durationHours=a=>{const h=(ts(a.endedAt)-ts(a.startedAt))/H;return Number.isFinite(h)&&h>=0?h:null};
// from e to são datas civis (AAAA-MM-DD), ambas inclusivas.
export function filterHistory(list,{client='',equipment='',equipmentIds,executor='',activity='',from='',to=''}={}){
 return list.filter(a=>(!client||a.clientId===client)&&(!equipment||a.equipmentIds.includes(equipment))
  &&(!equipmentIds||a.equipmentIds.some(id=>equipmentIds.has(id)))&&(!executor||a.executorIds.includes(executor))
  &&(!activity||a.activityIds.includes(activity))&&(!from||a.date>=from)&&(!to||a.date<=to));
}
export function historySummary(list){
 const has=(a,names)=>a.activities.some(n=>names.includes(n));
 return {attendances:list.length,activities:list.reduce((n,a)=>n+a.activities.length,0),
  preventive:list.filter(a=>has(a,PREVENTIVE)).length,corrective:list.filter(a=>has(a,[CORRECTIVE])).length,
  engineering:list.filter(a=>a.kind==='Engenharia / laudo').length,
  withPending:list.filter(a=>a.pending||a.situation==='Em andamento').length,
  withoutTimes:list.filter(a=>durationHours(a)===null).length,
  hours:list.reduce((n,a)=>n+(durationHours(a)??0),0),
  manHours:list.reduce((n,a)=>n+(durationHours(a)??0)*a.executorIds.length,0)};
}
export function historyLabor(list){
 const map=new Map();
 for(const a of list)for(const id of a.executorIds){const r=map.get(id)??{id,hours:0,visits:0};r.hours+=durationHours(a)??0;r.visits++;map.set(id,r)}
 return [...map.values()].sort((x,y)=>y.hours-x.hours);
}
export function mergeLabor(a,b){
 const map=new Map();
 for(const r of [...a,...b]){const x=map.get(r.id)??{id:r.id,hours:0,visits:0};x.hours+=r.hours;x.visits+=r.visits;map.set(r.id,x)}
 return [...map.values()].sort((x,y)=>y.hours-x.hours);
}
function union(ranges){
 const out=[];for(const [a,b] of ranges.filter(([a,b])=>b>a).sort((x,y)=>x[0]-y[0])){const last=out.at(-1);if(last&&a<=last[1])last[1]=Math.max(last[1],b);else out.push([a,b])}
 return out;
}
// Parada registrada por equipamento, sem somar intervalos sobrepostos.
// Falha: somente corretiva que começou com o equipamento parado.
export function historyDowntime(list,equipmentId,from,to){
 const a=ts(from),b=ts(to);
 const rows=list.filter(x=>x.equipmentIds.includes(equipmentId)&&x.downtimeStart&&x.downtimeEnd);
 const ranges=union(rows.map(x=>[Math.max(ts(x.downtimeStart),a),Math.min(ts(x.downtimeEnd),b)]));
 return {hours:ranges.reduce((n,[s,f])=>n+(f-s)/H,0),
  failures:rows.filter(x=>x.activities.includes(CORRECTIVE)&&ts(x.downtimeStart)>=a&&ts(x.downtimeStart)<b).length};
}

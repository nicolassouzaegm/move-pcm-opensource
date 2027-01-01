export function managementAlarms({equipment,occurrences,cycles,contracts,pending,events,visits,classes,asOf,today}){
 const rows=[],add=(type,level,e,text)=>rows.push({id:type+':'+e.id,type,level,equipmentId:e.id,clientId:e.client_id,text});
 const age=(x)=>Math.max(0,(Date.parse(asOf)-Date.parse(x))/3600000);
 const days=(x)=>(Date.parse(x+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000;
 const cycleById=new Map(cycles.map(c=>[c.id,c]));const classById=new Map(classes.map(c=>[c.visit_id,c]));
 for(const e of equipment){
  const stop=events.find(v=>v.equipment_id===e.id&&!v.ended_at);
  if(e.operational_status==='stopped'){const h=stop?age(stop.started_at):null;add('Parada','critical',e,h==null?'Equipamento parado; início não confirmado':'Parado há '+Math.floor(h)+' h'+(h>=24?' (≥ 24 h)':''))}
  const due=occurrences.filter(o=>cycleById.get(o.cycle_id)?.equipment_id===e.id&&o.status==='open'&&o.due_on&&days(o.due_on)<=6);
  const late=due.filter(o=>days(o.due_on)<0);if(late.length)add('Preventiva','critical',e,'Preventiva vencida');else if(due.length)add('Preventiva','attention',e,'Preventiva do mês pendente — última semana');
  const ending=contracts.filter(c=>c.equipment_id===e.id&&c.active&&c.ends_on&&days(c.ends_on)<=30);if(ending.length){const n=Math.min(...ending.map(c=>days(c.ends_on)));add('Contrato',n<0?'critical':'attention',e,n<0?'Contrato ativo no cadastro com vigência vencida':'Contrato vence em '+n+' dia(s)')}
  const old=pending.filter(p=>p.equipment_id===e.id&&p.status!=='resolved'&&age(p.opened_at)>=168);if(old.length)add('Pendência','attention',e,old.length+' pendência(s) há pelo menos 7 dias');
  const recent=visits.filter(v=>v.equipment_id===e.id&&v.status==='finalized'&&v.service_name==='Manutenção Corretiva'&&age(v.ended_at)<=720&&Date.parse(v.ended_at)<=Date.parse(asOf));const groups=new Map();
  for(const v of recent){const f=classById.get(v.id);if(!f||f.subsystem==='Não identificado'||f.component==='NÃO IDENTIFICADO')continue;const k=f.subsystem+' / '+f.component.trim().toUpperCase();groups.set(k,(groups.get(k)??0)+1)}
  const repeat=[...groups].filter(([,n])=>n>=2);if(repeat.length)add('Possível repetição','attention',e,repeat.map(([k,n])=>k+': '+n+' intervenções em 30 dias').join('; '));
 }
 return rows.sort((a,b)=>Number(b.level==='critical')-Number(a.level==='critical')||a.type.localeCompare(b.type)||a.id.localeCompare(b.id));
}

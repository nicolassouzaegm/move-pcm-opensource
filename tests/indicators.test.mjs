import test from 'node:test';
import assert from 'node:assert/strict';
import {equipmentMetrics,totalMetrics,laborByTechnician,preventiveSummary} from '../src/domain/indicators.mjs';
const e={id:'e',active:true,installation_status:'installed'};
const at=h=>new Date(Date.UTC(2026,11,1,h)).toISOString();
const v=(id,s,f,service_name='Manutenção Corretiva',final_state='running',technician_id='t',equipment_id='e')=>({id,equipment_id,technician_id,service_name,final_state,status:'finalized',started_at:at(s),ended_at:at(f)});
const d=(id,o,c,s,f)=>({id,equipment_id:'e',opening_visit_id:o,closing_visit_id:c,started_at:at(s),ended_at:f===null?null:at(f)});
test('sem histórico não inventa disponibilidade ou MTBF',()=>{const r=equipmentMetrics(e,[],[],at(0),at(12));assert.equal(r.availability,null);assert.equal(r.mtbf,null);assert.equal(r.mttr,null)});
test('parada planejada e falha sobreposta não são contadas duas vezes',()=>{
 const visits=[v('base',0,1),v('stop',3,4,'Manutenção Corretiva','stopped'),v('prev',4,6,'Manutenção Preventiva mensal','stopped','t2'),v('release',6,7),v('p2',9,10,'Manutenção Preventiva mensal')];
 const r=equipmentMetrics(e,visits,[d('d','stop','release',3,7)],at(1),at(11));
 assert.equal(r.observedHours,10);assert.equal(r.plannedHours,1);assert.equal(r.unplannedHours,4);assert.equal(r.eligibleHours,9);assert.equal(r.operatingHours,5);assert.equal(r.mttr,null);assert.equal(r.incomplete,1);assert.equal(r.mtbf,5);assert.ok(Math.abs(r.availability-100*5/9)<1e-9);
});
test('parada aberta atravessa período e não entra no MTTR',()=>{const r=equipmentMetrics(e,[v('base',0,1),v('stop',2,3,'Manutenção Corretiva','stopped')],[d('d','stop',null,2,null)],at(4),at(8));assert.equal(r.unplannedHours,4);assert.equal(r.availability,0);assert.equal(r.mttr,null);assert.equal(r.failures,0);assert.equal(r.incomplete,1)});
test('desmontagem exclui período fora de serviço e não é reparo',()=>{const r=equipmentMetrics(e,[v('base',0,1),v('stop',2,3,'Manutenção Corretiva','stopped'),v('off',5,6,'Desmontagem','unknown'),v('on',9,10,'Instalação')],[d('d','stop','off',2,6)],at(1),at(12));assert.equal(r.observedHours,6);assert.equal(r.unplannedHours,3);assert.equal(r.mttr,null);assert.equal(r.recordedDowntimeHours,4)});
test('período histórico antes da desmontagem não perde exposição',()=>{const r=equipmentMetrics({...e,installation_status:'dismantled'},[v('base',0,1),v('off',8,9,'Desmontagem','unknown')],[],at(2),at(5));assert.equal(r.observedHours,3);assert.equal(r.availability,100)});
test('homologação não cria exposição nem horas técnicas',()=>{const x=v('test',0,1,'Manutenção Corretiva','running','0000000a-0000-4000-8000-000000000001');assert.equal(equipmentMetrics(e,[x],[],at(0),at(10)).availability,null);assert.deepEqual(laborByTechnician([x],at(0),at(10)),[])});
test('agregação ponderada e horas recortadas por período',()=>{const x=equipmentMetrics(e,[v('base',0,1)],[],at(1),at(11));const y=equipmentMetrics({...e,id:'e2'},[],[],at(1),at(11));assert.equal(totalMetrics([x,y]).availability,100);assert.equal(laborByTechnician([v('a',0,4),v('b',4,8)],at(2),at(6))[0].hours,4)});
test('competência, vencimento, atraso e ciclo encerrado',()=>{const o=(status,due_on,completed_at=null)=>({competence:due_on.slice(0,7)+'-01',status,due_on,completed_at});const r=preventiveSummary([o('completed','2026-12-31','2026-12-20T15:00:00Z'),o('open','2026-12-31'),o('open','2026-11-30'),o('cycle_closed','2026-12-31')],'2026-12-20','2026-12');assert.deepEqual(r,{scheduled:2,completed:1,onTime:1,open:1,overdue:0,backlog:1,completion:50})});

test('atendimento entre desmontagem e nova montagem não reabre exposição',()=>{const r=equipmentMetrics(e,[v('base',0,1),v('off',3,4,'Desmontagem','unknown'),v('visit',5,6,'Visita técnica'),v('on',8,9,'Instalação')],[],at(1),at(11));assert.equal(r.observedHours,4)});
test('teste posterior interrompe exposição até nova confirmação real',()=>{const r=equipmentMetrics(e,[v('base',0,1),v('test',4,5,'Manutenção Corretiva','running','0000000a-0000-4000-8000-000000000001'),v('real',7,8)],[],at(1),at(11));assert.equal(r.observedHours,6)});
test('prazo civil de São Paulo considera conclusão depois da meia-noite UTC',()=>{const r=preventiveSummary([{competence:'2026-11-01',due_on:'2026-11-30',status:'completed',completed_at:'2026-12-01T02:30:00Z'}],'2026-12-20','2026-11');assert.equal(r.onTime,1)});

test('MTTR usa duração efetiva documentada, não a indisponibilidade',()=>{
 const visits=[v('base',0,1),v('stop',2,3,'Manutenção Corretiva','stopped'),v('release',9,10)];
 const r=equipmentMetrics(e,visits,[{...d('d','stop','release',2,10),repair_duration_minutes:90}],at(1),at(12));
 assert.equal(r.recordedDowntimeHours,8);assert.equal(r.mttr,1.5);assert.equal(r.repairCount,1);assert.equal(r.incomplete,0);
 assert.equal(totalMetrics([r]).mttr,1.5);
});
test('MTTR não usa duração ausente, negativa ou maior que a parada',()=>{
 const visits=[v('base',0,1),v('stop',2,3,'Manutenção Corretiva','stopped'),v('release',9,10)];
 for(const repair_duration_minutes of [null,0,-1,481,'90']){
  const r=equipmentMetrics(e,visits,[{...d('d','stop','release',2,10),repair_duration_minutes}],at(1),at(12));
  assert.equal(r.mttr,null);assert.equal(r.repairCount,0);assert.equal(r.incomplete,1);assert.equal(r.recordedDowntimeHours,8);
 }
});

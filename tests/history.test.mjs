import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeHistory,filterHistory,historySummary,historyLabor,historyDowntime,mergeLabor} from '../src/domain/history.mjs';
const types=[{id:'c',name:'Manutenção Corretiva'},{id:'p',name:'Manutenção Preventiva mensal'},{id:'e',name:'Engenharia / laudo'}];
const row=(id,o={})=>({id,auvo_task_id:id,client_id:'cli',attendance_date:'2026-12-10',started_at:'2026-12-10T08:00:00-03:00',ended_at:'2026-12-10T10:00:00-03:00',kind:'Corretiva',situation:'Concluído',
 historical_attendance_equipment:[{equipment_id:'e1'}],historical_attendance_executors:[{profile_id:'u1'}],historical_attendance_activities:[{service_type_id:'c'}],...o});
const many=(ids,key)=>ids.map(v=>({[key]:v}));
const list=normalizeHistory([
 row('multi',{historical_attendance_equipment:many(['e1','e2'],'equipment_id'),historical_attendance_executors:many(['u1','u2'],'profile_id'),historical_attendance_activities:many(['c','p'],'service_type_id')}),
 row('eng',{kind:'Engenharia / laudo',historical_attendance_equipment:[],historical_attendance_activities:many(['e'],'service_type_id')}),
 row('semhora',{started_at:null,ended_at:null,attendance_date:'2026-12-02'}),
],types);
test('múltiplos vínculos não multiplicam duração nem contagem',()=>{
 const s=historySummary(list);
 assert.equal(s.attendances,3);assert.equal(s.activities,4);assert.equal(s.hours,4);assert.equal(s.manHours,6);
 assert.equal(s.preventive,1);assert.equal(s.corrective,2);
});
test('engenharia sem equipamento e atendimento sem horários são preservados',()=>{
 const s=historySummary(list);assert.equal(s.engineering,1);assert.equal(s.withoutTimes,1);
 assert.deepEqual(list[1].equipmentIds,[]);assert.equal(historyLabor(list).find(r=>r.id==='u1').hours,4);
});
test('filtros por equipamento, executor, atividade e período',()=>{
 assert.equal(filterHistory(list,{equipment:'e2'}).length,1);
 assert.equal(filterHistory(list,{executor:'u2'}).length,1);
 assert.equal(filterHistory(list,{activity:'e'}).length,1);
 assert.equal(filterHistory(list,{from:'2026-12-03',to:'2026-12-10'}).length,2);
});
test('paradas sobrepostas não somam em dobro e só existem quando registradas',()=>{
 const stop={downtime_started_at:'2026-12-10T08:00:00-03:00',downtime_ended_at:'2026-12-10T10:00:00-03:00'};
 const l=normalizeHistory([row('a',stop),row('b',stop),row('c')],types);
 assert.deepEqual(historyDowntime(l,'e1','2026-12-01T00:00:00-03:00','2026-12-31T00:00:00-03:00'),{hours:2,failures:2});
 assert.equal(historyDowntime(list,'e1','2026-12-01T00:00:00-03:00','2026-12-31T00:00:00-03:00').hours,0);
});
test('horas do histórico somam às do PCM por pessoa',()=>{
 assert.deepEqual(mergeLabor([{id:'u1',hours:1,visits:1}],[{id:'u1',hours:2,visits:1}]),[{id:'u1',hours:3,visits:2}]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {canAccessMoveAi,civilDate,isDenied,laudoSummary,operationalSummary} from '../src/domain/move-ai.mjs';

const T='0000000a-0000-4000-8000-000000000001';
const vazio=()=>({as_of:'2026-12-20T12:00:00Z',clients:[],equipment:[],contracts:[],cycles:[],occurrences:[],visits:[],pending:[],downtime:[]});
const eq=(id,x={})=>({id,name:id,client_id:'c',auvo_id:'a-'+id,active:true,installation_status:'installed',operational_status:'running',...x});
const visit=(id,equipment_id,x={})=>({id,equipment_id,technician_id:'t',status:'finalized',ended_at:'2026-12-10T12:00:00Z',...x});
const occ=(id,cycle_id,due_on,x={})=>({id,cycle_id,competence:due_on.slice(0,7)+'-01',due_on,status:'open',...x});

test('somente administrador ativo acessa',()=>{
 assert.equal(canAccessMoveAi({role:'admin',active:true}),true);
 for(const p of [null,{role:'admin',active:false},{role:'technician',active:true},{role:'manager',active:true}])assert.equal(canAccessMoveAi(p),false);
});
test('recusa do banco é falta de acesso; falha de rede não',()=>{
 assert.equal(isDenied({code:'P0001',message:'Acesso restrito ao administrador'}),true);
 assert.equal(isDenied({code:'42501',message:'x'}),true);
 assert.equal(isDenied(new TypeError('Failed to fetch')),false);
});
test('resposta vazia dá zero; incompleta é erro',()=>{
 const r=operationalSummary(vazio());
 assert.deepEqual([r.equipment.active,r.overdue.preventives,r.nextDays.items,r.pending.total,r.stopped.length,r.contracts.expired.length],[0,0,0,0,0,0]);
 assert.throws(()=>operationalSummary(null));
 assert.throws(()=>operationalSummary({...vazio(),pending:undefined}));
 assert.throws(()=>operationalSummary({...vazio(),as_of:''}));
});
test('data civil de São Paulo, não UTC',()=>{
 assert.equal(civilDate('2026-12-01T02:30:00Z'),'2026-11-30');
 assert.equal(operationalSummary({...vazio(),as_of:'2027-01-01T02:00:00Z'}).today,'2026-12-31');
});
test('preventivas: item difere de preventiva; ciclo encerrado e teste ficam fora',()=>{
 const s={...vazio(),
  equipment:[eq('a'),eq('b'),eq('fim'),eq('teste',{auvo_id:'PCM-TEST-1'}),eq('off',{installation_status:'dismantled'}),eq('inativo',{active:false})],
  cycles:[...['a','b','teste'].map(id=>({id:'k-'+id,equipment_id:id,ended_at:null})),{id:'k-fim',equipment_id:'fim',ended_at:'2026-11-01'}],
  occurrences:[occ('1','k-a','2026-11-30'),occ('2','k-a','2026-11-30'),occ('3','k-b','2026-12-20'),occ('4','k-b','2026-12-26'),occ('5','k-fim','2026-11-30'),occ('6','k-teste','2026-11-30'),occ('7','k-a','2026-10-31',{status:'completed'}),occ('8','k-a','2026-09-30',{status:'cycle_closed'})]};
 const r=operationalSummary(s);
 assert.equal(r.equipment.active,3);
 assert.deepEqual([r.overdue.preventives,r.overdue.items],[1,2]);
 // hoje (20) e hoje+6 (26) entram
 assert.deepEqual([r.nextDays.preventives,r.nextDays.items],[1,2]);
 const fora=operationalSummary({...s,occurrences:[occ('9','k-b','2026-12-27')]});
 assert.equal(fora.nextDays.preventives,0);
});
test('pendências: resolvida, origem de teste e origem ausente ficam fora; bloqueio nulo não é "não"',()=>{
 const p=(id,x={})=>({id,equipment_id:'a',origin_visit_id:'v',status:'open',safety_blocking:null,description:id,opened_at:'2026-12-01T12:00:00Z',...x});
 const r=operationalSummary({...vazio(),equipment:[eq('a')],visits:[visit('v','a'),visit('h','a',{technician_id:T,ended_at:'2026-12-01T00:00:00Z'})],
  pending:[p('nula'),p('bloq',{safety_blocking:true,status:'in_progress'}),p('nao',{safety_blocking:false}),p('resolvida',{status:'resolved',safety_blocking:true}),p('teste',{origin_visit_id:'h'}),p('orfa',{origin_visit_id:'x'})]});
 assert.equal(r.pending.total,3);assert.equal(r.pending.blocking.length,1);assert.equal(r.pending.unclassified,1);
});
test('parados: parada programada não conta; último atendimento de teste deixa a condição não confirmada',()=>{
 const r=operationalSummary({...vazio(),
  equipment:[eq('a',{operational_status:'stopped'}),eq('b',{operational_status:'planned_outage'}),eq('c',{operational_status:'stopped'})],
  visits:[visit('v','a'),visit('h','c',{technician_id:T})],
  downtime:[{id:'d',equipment_id:'a',opening_visit_id:'v',started_at:'2026-12-10T02:00:00Z',ended_at:null}]});
 assert.deepEqual(r.stopped.map(x=>[x.id,x.date]),[['a','2026-12-09']]);
 assert.equal(r.equipment.unconfirmed,1);
});
test('contratos: vencido, até 30 dias, indeterminado e encerrado',()=>{
 const k=(id,ends_on,active=true)=>({id,equipment_id:'a',ends_on,active});
 const r=operationalSummary({...vazio(),equipment:[eq('a')],contracts:[k('vencido','2026-12-19'),k('hoje','2026-12-20'),k('d30','2027-01-19'),k('d31','2027-01-20'),k('sem',null),k('encerrado','2026-01-01',false)]});
 assert.deepEqual(r.contracts.expired.map(x=>x.id),['vencido']);
 assert.deepEqual(r.contracts.expiring.map(x=>x.id),['hoje','d30']);
});
test('laudos: hotéis sempre; outros só com acesso a Vendas e com o corte de 90 dias',()=>{
 const l=(id,hotel,due_on)=>({id,hotel,client_name:'C',service:'S',due_on});
 const rows=[l('h-velho',true,'2025-01-01'),l('h-sem',true,null),l('h-30',true,'2027-01-19'),l('h-31',true,'2027-01-20'),l('v-velho',false,'2025-01-01'),l('v',false,'2026-12-01')];
 const so=laudoSummary(rows,'2026-12-20',false),todos=laudoSummary(rows,'2026-12-20',true);
 assert.deepEqual([so.total,so.late.length,so.wait.length],[4,2,1]);
 assert.deepEqual([todos.total,todos.late.length],[5,3]);
 assert.deepEqual(laudoSummary([],'2026-12-20',true),{total:0,late:[],wait:[]});
});

test('aniversário de contrato: próximos 60 dias, na virada do ano e em 29 de fevereiro',()=>{
 const k=(id,starts_on,x={})=>({id,equipment_id:'a',active:true,starts_on,ends_on:null,...x});
 const em=(as_of,contracts)=>operationalSummary({...vazio(),as_of,equipment:[eq('a')],contracts}).contracts.anniversaries.map(r=>[r.id,r.date]);
 assert.deepEqual(em('2026-12-20T12:00:00Z',[k('virada','2026-01-05'),k('hoje','2025-12-20'),k('longe','2025-05-01'),k('novo','2026-12-21'),k('inativo','2026-01-05',{active:false}),k('encerra','2026-01-10',{ends_on:'2026-12-31'})]),
  [['hoje','2026-12-20'],['virada','2027-01-05']]);
 assert.deepEqual(em('2027-02-01T12:00:00Z',[k('bissexto','2024-02-29')]),[['bissexto','2027-02-28']]);
});

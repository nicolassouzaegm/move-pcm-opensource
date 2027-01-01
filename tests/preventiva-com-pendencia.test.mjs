import test from 'node:test';
import assert from 'node:assert/strict';
import {encerrarAtendidas,groupPreventives,preventiveSummary} from '../src/domain/indicators.mjs';

const item=(id,status,competence='2026-12-01',extra={})=>({id,cycle_id:'c',competence,due_on:competence.slice(0,7)+'-28',status,...extra});
const feito=(id,competence)=>item(id,'completed',competence,{completed_visit_id:'v',completed_at:'2026-12-30T15:00:00Z'});
const agrupar=o=>groupPreventives(o,()=>'grua');

test('preventiva realizada com itens não feitos fica concluída',()=>{
 const [g]=agrupar([feito('a'),item('b','open')]);
 assert.deepEqual([g.status,g.done,g.total,g.visit_ids],['completed',1,2,['v']]);
 assert.equal(preventiveSummary([g],'2027-01-10','2026-12').overdue,0);
});
test('mês atrasado só com item não feito também fecha com a visita seguinte',()=>{
 const r=agrupar([item('a','open','2026-11-01'),feito('b')]);
 assert.deepEqual(r.map(g=>g.status),['completed','completed']);
});
test('o mês seguinte e outro equipamento continuam pendentes',()=>{
 const r=encerrarAtendidas([feito('x'),item('a','open','2027-01-01'),item('b','open',undefined,{cycle_id:'outro'})]);
 assert.deepEqual(r.map(o=>o.status),['completed','open','open']);
});
test('baixa sem visita (histórico importado) não encerra o que ficou aberto',()=>{
 assert.equal(agrupar([item('a','completed',undefined,{completed_historical_id:'h',completed_at:'2026-12-30T15:00:00Z'}),item('b','open')])[0].status,'open');
});

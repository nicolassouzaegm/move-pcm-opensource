import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextCompetence, scheduledItems, checklist } from '../src/domain/maintenance.mjs';

const items = [1,3,6,12].map((intervalMonths,i)=>({id:['M','T','S','A'][i],intervalMonths}));
const ids = (month)=>scheduledItems('2027-01',month,items).map(i=>i.id);

test('montagem inicia no mês seguinte, inclusive virada do ano',()=>{
  assert.equal(nextCompetence('2026-12-19'),'2027-01');
  assert.throws(()=>nextCompetence('2027-02-30'));
});
test('periodicidades mantêm a âncora do ciclo',()=>{
  assert.deepEqual(ids('2026-12'),[]);
  assert.deepEqual(ids('2027-01'),['M']);
  assert.deepEqual(ids('2027-03'),['M','T']);
  assert.deepEqual(ids('2027-06'),['M','T','S']);
  assert.deepEqual(ids('2027-12'),['M','T','S','A']);
});
test('pendências não duplicam itens e preservam competências vencidas',()=>{
  const open=[{itemId:'T',competence:'2027-03'},{itemId:'M',competence:'2027-02'},{itemId:'M',competence:'2027-03'},{itemId:'M',competence:'2027-03'}];
  const result=checklist('2027-01','2027-04',items,open);
  assert.deepEqual(result.map(i=>[i.id,i.dueThisMonth,i.overdueCompetences]),[['M',true,['2027-02','2027-03']],['T',false,['2027-03']]]);
  assert.ok(ids('2027-06').includes('T'));
});
test('periodicidade personalizada e validação',()=>{
  assert.equal(scheduledItems('2027-01','2027-05',[{id:'X',intervalMonths:5}]).length,1);
  assert.throws(()=>scheduledItems('2027-01','2027-01',[{id:'X',intervalMonths:0}]));
});

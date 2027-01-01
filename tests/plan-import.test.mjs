import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePlan,parseDelimited,frequency} from '../src/domain/plan-import.mjs';

test('modelo completo com título antes do cabeçalho',()=>{
 const r=parsePlan([['INSPEÇÃO E MANUTENÇÃO PREVENTIVA - ELEVADOR'],['Conforme NBR 16200'],['Item','Subsistema','Verificação / Ação','Frequência','Critério de Aceitação'],[1,'Portas','Verificar funcionamento','Mensal','Sem falhas'],[2,null,'Testar freio','Trimestral','Atua']]);
 assert.equal(r.items.length,2);
 assert.deepEqual([r.items[1].code,r.items[1].subsystem,r.items[1].interval_months],['2','Portas',3]);
});
test('só atividade e periodicidade, com seções',()=>{
 const r=parsePlan([['Atividade','Periodicidade'],['CABINA',''],['Limpar trilhos','Semestral'],['Lubrificar','a cada 2 meses'],['Conferir','quando der']]);
 assert.deepEqual(r.items.map(i=>[i.code,i.subsystem,i.interval_months]),[['1','CABINA',6],['2','CABINA',2],['3','CABINA',1]]);
 assert.ok(r.items[2].warning);
});
test('colunas marcadas com X',()=>{
 const r=parsePlan([['Item','Descrição','Mensal','Trimestral','Anual'],['1','Cabos','','X',''],['2','Laudo','','','x']]);
 assert.deepEqual(r.items.map(i=>i.interval_months),[3,12]);
});
test('lista colada sem cabeçalho não quebra nas vírgulas',()=>{
 const r=parsePlan(parseDelimited('Verificar portas, botões e luz\nTestar freio de emergência'));
 assert.equal(r.items.length,2);
 assert.equal(r.items[0].description,'Verificar portas, botões e luz');
});
test('células coladas do Excel e CSV com aspas',()=>{
 assert.equal(parsePlan(parseDelimited('Atividade\tFrequência\nTroca de óleo\tAnual')).items[0].interval_months,12);
 assert.deepEqual(parseDelimited('Atividade;Frequência\n"Checar; limpar";Mensal')[1],['Checar; limpar','Mensal']);
});
test('códigos repetidos ganham número próprio',()=>{
 const r=parsePlan([['Item','Atividade'],['1','a'],['1','b']]);
 assert.equal(new Set(r.items.map(i=>i.code)).size,2);
});
test('frequências',()=>{assert.equal(frequency('6 meses').months,6);assert.equal(frequency('1 ano').months,12);assert.equal(frequency('Semanal').months,1)});
import {groupPreventives,preventiveSummary} from '../src/domain/indicators.mjs';
test('um equipamento no mês conta como uma preventiva',()=>{
 const o=(id,status,item)=>({id:item,cycle_id:id,competence:'2026-12-01',due_on:'2026-12-31',status,completed_at:status==='completed'?'2026-12-10T12:00:00Z':null,completed_visit_id:status==='completed'?'v':null});
 const rows=groupPreventives([o('a','completed','1'),o('a','open','2'),o('b','completed','3'),o('b','completed','4'),o('b','cycle_closed','5')],c=>c);
 const s=preventiveSummary(rows,'2026-12-22','2026-12');
 // O equipamento “a” foi atendido com um item não feito: conta como concluído.
 assert.deepEqual([s.scheduled,s.completed,rows[0].done,rows[0].total,rows[1].total],[2,2,1,2,2]);
});
import {lastWeek,lastPreventive} from '../src/domain/indicators.mjs';
import {managementAlarms} from '../src/domain/alarms.mjs';
test('alerta de preventiva só na última semana do mês',()=>{
 assert.equal(lastWeek('2026-12-31','2026-12-24'),false);assert.equal(lastWeek('2026-12-31','2026-12-25'),true);assert.equal(lastWeek('2026-12-31','2026-12-31'),true);
 const base={equipment:[{id:'e'}],occurrences:[{cycle_id:'c',status:'open',due_on:'2026-12-31'}],cycles:[{id:'c',equipment_id:'e'}],contracts:[],pending:[],events:[],visits:[],classes:[],asOf:'2026-12-22T12:00:00Z'};
 assert.equal(managementAlarms({...base,today:'2026-12-22'}).length,0);
 assert.equal(managementAlarms({...base,today:'2026-12-26'}).length,1);
});
test('montagem reinicia a contagem da última preventiva',()=>{
 const v=(service_name,ended_at)=>({equipment_id:'e',status:'finalized',service_name,ended_at});
 assert.equal(lastPreventive('e',[v('Manutenção Preventiva mensal','2026-10-05T12:00:00Z'),v('Instalação','2026-11-05T12:00:00Z')]),null);
 assert.equal(lastPreventive('e',[],[{equipmentIds:['e'],activities:['Manutenção Preventiva mensal'],date:'2026-11-20'}]),'2026-11-20');
});
import {byCode} from '../src/domain/plan-import.mjs';
test('atividades em ordem numérica',()=>{assert.deepEqual(['10','2','1','11','3'].sort(byCode),['1','2','3','10','11'])});

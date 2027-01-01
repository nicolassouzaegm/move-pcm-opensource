import test from 'node:test';
import assert from 'node:assert/strict';
import {montarTarefas,atuais,porClienteNaOrdem,lerPlano,textoDoPlano,planoDasLinhas,itensDoTecnico,PLANO_VAZIO,mudancas} from '../src/domain/planejamento.mjs';

const fontes={
 clientes:[{id:'c',name:'Alfa'},{id:'d',name:'Beta'}],
 equipamentos:[{id:'e',client_id:'c',name:'Elevador 1',asset_code:'X',active:true},{id:'f',client_id:'d',name:'Grua',active:true},{id:'z',client_id:'d',name:'Parado',active:false},{id:'t',client_id:'d',name:'Teste',auvo_id:'PCM-TEST-1',active:true}],
 ciclos:[{id:'k',equipment_id:'e',ended_at:null},{id:'l',equipment_id:'f',ended_at:null},{id:'m',equipment_id:'z',ended_at:null},{id:'n',equipment_id:'t',ended_at:null},{id:'fim',equipment_id:'e',ended_at:'2026-01-01'}],
 ocorrencias:[
  {cycle_id:'k',competence:'2026-12-01',due_on:'2026-12-31',status:'open'},{cycle_id:'k',competence:'2026-12-01',due_on:'2026-12-20',status:'open'},
  {cycle_id:'l',competence:'2027-01-01',due_on:'2027-01-31',status:'open'},
  ...['m','n','fim'].map(cycle_id=>({cycle_id,competence:'2026-12-01',due_on:'2026-12-31',status:'open'})),
  {cycle_id:'l',competence:'2026-11-01',due_on:'2026-11-30',status:'completed'}],
 visitas:[{id:'v',technician_id:'u',status:'finalized'}],
 pendencias:[{id:'p',equipment_id:'f',origin_visit_id:'v',status:'open',description:'Cabo gasto',safety_blocking:true},{id:'q',equipment_id:'f',origin_visit_id:'v',status:'resolved',description:'ok'},{id:'r',equipment_id:'f',origin_visit_id:'outra',status:'open',description:'sem origem'}],
};
const tarefas=montarTarefas(fontes,'2026-12-26');

test('uma tarefa por preventiva e pendência, bloqueante e vencida primeiro',()=>{
 assert.deepEqual(tarefas.map(t=>t.id),['t-p','p-e|2026-12','p-f|2027-01']);
 assert.deepEqual([tarefas[1].itens??null,tarefas[1].prazo,tarefas[1].vencida,tarefas[1].detalhe],[2,'2026-12-20',true,'2 item(ns) · prazo 20/12/2026']);
 assert.equal(tarefas[1].titulo,'Preventiva 12/2026');
});
test('competências futuras saem da lista atual',()=>{
 assert.deepEqual(atuais(tarefas,'2026-12-26').map(t=>t.id),['t-p','p-e|2026-12']);
 assert.deepEqual(porClienteNaOrdem(tarefas).map(g=>[g.cliente,g.tarefas.length]),[['Beta',2],['Alfa',1]]);
});
test('o plano guardado no aparelho é conferido antes de usar',()=>{
 for(const ruim of [null,'','{','[]','null'])assert.deepEqual(lerPlano(ruim),PLANO_VAZIO);
 assert.deepEqual(lerPlano(JSON.stringify({datas:{a:'2026-12-28',b:5},encaixes:[{id:'1',dia:'2026-12-28',texto:'x'},{id:2}]})),{datas:{a:'2026-12-28'},encaixes:[{id:'1',dia:'2026-12-28',texto:'x'}]});
});
test('texto para compartilhar',()=>{
 assert.equal(textoDoPlano('2026-12-28',tarefas.slice(0,2),[{id:'1',dia:'2026-12-28',texto:'Porta presa no Alfa'}]),
  'Plano de 28/12/2026\n1. Encaixe: Porta presa no Alfa\n2. Beta — Grua — Pendência técnica: Cabo gasto\n3. Alfa — Elevador 1 · X — Preventiva 12/2026 (prazo 20/12/2026)');
});

test('linhas do banco viram o plano da tela, com o técnico de cada item',()=>{
 assert.deepEqual(planoDasLinhas([{id:'t-p',day:'2026-12-28',note:'',technician_id:null},{id:'e-1',day:'2026-12-29',note:'Porta',technician_id:'u'}]),
  {datas:{'t-p':'2026-12-28'},encaixes:[{id:'e-1',dia:'2026-12-29',texto:'Porta'}],tecnicos:{'e-1':'u'}});
});
test('técnico vê de hoje em diante, sem o que já foi concluído ou resolvido',()=>{
 const l=(id,day,note='')=>({id,day,note});
 const itens=itensDoTecnico([l('e-1','2026-12-25','ontem'),l('e-2','2026-12-28','Encaixe fictício'),l('p-e|2026-12','2026-12-26'),l('p-f|2026-11','2026-12-26'),l('t-p','2026-12-26'),l('t-q','2026-12-26'),l('t-sumiu','2026-12-26')],fontes,'2026-12-26');
 assert.deepEqual(itens.map(i=>[i.id,i.cliente,i.titulo]),[['p-e|2026-12','Alfa','Preventiva 12/2026'],['t-p','Beta','Pendência técnica'],['e-2','','Encaixe']]);
});

test('o técnico vê o que é novo, o que mudou de dia e o que saiu', () => {
  const itens = [{ id: 'a', dia: '2026-12-27' }, { id: 'b', dia: '2026-12-28' }, { id: 'c', dia: '2026-12-27' }];
  assert.deepEqual(mudancas(null, itens, '2026-12-26'), { marcas: {}, saiu: 0 });
  assert.deepEqual(mudancas({ a: '2026-12-27', b: '2026-12-27', d: '2026-12-27', velho: '2026-12-25' }, itens, '2026-12-26'),
    { marcas: { b: 'Mudou de dia', c: 'Novo' }, saiu: 1 });
});

test('plano de um técnico: os dele e os de todos',async()=>{
 const {doTecnico}=await import('../src/domain/planejamento.mjs');
 const itens=[{id:'a'},{id:'b'},{id:'c'}],tecnicos={a:'u',b:'v'};
 assert.deepEqual(doTecnico(itens,tecnicos,'u').map(i=>i.id),['a','c']);
 assert.equal(doTecnico(itens,tecnicos,'').length,3);
});

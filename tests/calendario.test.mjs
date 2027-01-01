import test from 'node:test';
import assert from 'node:assert/strict';
import {diaCivil,gradeDoMes,montarEventos,porDia,semanaDe,somarDias,somarMeses} from '../src/domain/calendario.mjs';

test('grade de domingo a sábado cobre quatro, cinco e seis semanas e a virada do ano',()=>{
 assert.equal(gradeDoMes('2026-02-15').length,4);
 assert.equal(gradeDoMes('2026-12-26').length,5);
 const agosto=gradeDoMes('2026-08-01');
 assert.deepEqual([agosto.length,agosto[0][0],agosto[5][6]],[6,'2026-07-26','2026-09-05']);
 const dez=gradeDoMes('2026-12-01');
 assert.deepEqual([dez[0][0],dez.at(-1)[6]],['2026-11-29','2027-01-02']);
 assert.deepEqual([somarMeses('2026-12-31',1),somarMeses('2027-01-31',-1),somarDias('2026-12-31',1)],['2027-01-01','2026-12-01','2027-01-01']);
 assert.deepEqual([semanaDe('2027-01-01')[0],semanaDe('2027-01-01')[6]],['2026-12-27','2027-01-02']);
 assert.equal(diaCivil('2027-01-01T02:30:00Z'),'2026-12-31','dia de Brasília, não de Londres');
});

const base={visitas:[],importados:[],avisos:[],ocorrencias:[],ciclos:[],clientes:[{id:'c',name:'Cliente'},{id:'t',name:'Teste',auvo_id:'PCM-TEST-9'}],
 equipamentos:[{id:'e',client_id:'c',name:'Elevador',asset_code:'1',active:true},{id:'x',client_id:'t',name:'Simulado',auvo_id:'PCM-TEST-1',active:true}]};
const visita=(id,started_at,x={})=>({id,equipment_id:'e',client_id:'c',technician_id:'u',status:'finalized',started_at,service_types:{name:'Corretiva'},...x});

test('executado sem planejamento aparece, sem duplicar aviso concluído nem preventiva feita, e sem homologação',()=>{
 const lista=montarEventos({...base,
  visitas:[visita('v1','2026-12-10T13:00:00Z'),visita('v2','2026-12-10T11:00:00Z'),visita('rascunho','2026-12-10T12:00:00Z',{status:'draft'}),visita('teste','2026-12-10T12:00:00Z',{equipment_id:'x'})],
  importados:[{id:'h',clientName:'Importado',date:'2026-12-10',startedAt:null,activities:['Preventiva'],equipmentIds:['e']}],
  avisos:[{id:'p',client_id:'c',client_name:'Cliente',service_date:'2026-12-11',message:'Lançar',status:'pending'},{id:'feito',client_id:'c',client_name:'Cliente',service_date:'2026-12-10',message:'Lançar',status:'completed'},
   {id:'sim',client_id:'t',client_name:'Teste',service_date:'2026-12-11',message:'Lançar',status:'pending'}],
  ciclos:[{id:'k',equipment_id:'e',ended_at:null},{id:'fim',equipment_id:'e',ended_at:'2026-01-01'}],
  ocorrencias:[{cycle_id:'k',competence:'2026-12-01',due_on:'2026-12-31',status:'open'},{cycle_id:'k',competence:'2026-12-01',due_on:'2026-12-20',status:'open'},
   {cycle_id:'k',competence:'2026-11-01',due_on:'2026-11-30',status:'completed'},{cycle_id:'fim',competence:'2026-12-01',due_on:'2026-12-31',status:'open'}],
 },'2026-12-26');
 assert.deepEqual(lista.map(e=>[e.dia,e.hora,e.situacao,e.id]),[
  ['2026-12-10','08:00','executado','v-v2'],['2026-12-10','10:00','executado','v-v1'],['2026-12-10',null,'executado','h-h'],
  ['2026-12-11',null,'aviso','a-p']]);
 assert.ok(!lista.some(e=>e.id.startsWith('p-')));
 assert.equal(porDia(lista).get('2026-12-10').length,3);
});

test('dia lotado mantém todos os registros em ordem de horário',()=>{
 const visitas=Array.from({length:40},(_,i)=>visita('v'+i,new Date(Date.UTC(2026,11,31,3,0)+(39-i)*1800000).toISOString()));
 const dia=porDia(montarEventos({...base,visitas},'2026-12-26')).get('2026-12-31');
 assert.equal(dia.length,40);assert.equal(dia[0].hora,'00:00');assert.equal(dia.at(-1).hora,'19:30');
});

test('cada registro leva quem fez e o tipo, para os filtros', () => {
  const [v] = montarEventos({ ...base, visitas: [visita('v', '2026-12-10T13:00:00Z')] }, '2026-12-26');
  assert.deepEqual([v.pessoas, v.tipos], [['u'], ['Corretiva']]);
});

test('cada registro leva o equipamento, para o filtro', () => {
  const lista = montarEventos({ ...base, visitas: [visita('v', '2026-12-10T13:00:00Z')],
    importados: [{ id: 'h', clientName: 'Importado', date: '2026-12-11', startedAt: null, activities: [], equipmentIds: ['e', 'x'] }] }, '2026-12-26');
  assert.deepEqual(lista.map(e => e.equipamentos), [['e'], ['e']], 'equipamento de homologação fica de fora');
});

test('o plano do dia entra no calendário e some quando é feito', () => {
  const lista = montarEventos({ ...base, ciclos: [{ id: 'k', equipment_id: 'e', ended_at: null }],
    ocorrencias: [{ cycle_id: 'k', competence: '2026-12-01', due_on: '2027-03-01', status: 'open', foraDoPeriodo: true }],
    pendencias: [{ id: '1', equipment_id: 'e', status: 'open', description: 'Porta' }, { id: '2', equipment_id: 'e', status: 'resolved', description: 'x' }],
    planos: [{ id: 'p-e|2026-12', day: '2026-12-10', technician_id: 'u' }, { id: 'p-e|2026-11', day: '2026-12-10', technician_id: null },
      { id: 't-1', day: '2026-12-11', technician_id: null }, { id: 't-2', day: '2026-12-11', technician_id: null }, { id: 'e-9', day: '2026-12-12', note: 'Encaixe fictício', technician_id: null }] }, '2026-12-26');
  assert.deepEqual(lista.map(e => [e.id, e.situacao, e.paraTodos]), [['d-p-e|2026-12', 'plano', false], ['d-t-1', 'plano', true], ['d-e-9', 'plano', true]], 'o prazo fora do período não vira evento');
  assert.match(lista[0].titulo, /^Preventiva 12\/2026 — /);
});

test('encaixe manual mantém hora, técnico e equipamento e aceita laudo sem equipamento',()=>{
 const eventos=montarEventos({...base,visitas:[visita('laudo','2026-12-09T13:00:00Z',{equipment_id:null})],
 importados:[],avisos:[],ciclos:[],ocorrencias:[],planos:[{id:'e-10',day:'2026-12-09',technician_id:'u',appointment_equipment:'e',appointment_client:'c',appointment_time:'08:30:00',note:'Revisão'}]},'2026-12-22');
 assert.deepEqual(eventos.map(e=>[e.hora,e.pessoas,e.equipamentos]),[['08:30',['u'],['e']],['10:00',['u'],[]]]);
});

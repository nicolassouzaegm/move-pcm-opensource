import test from 'node:test';
import assert from 'node:assert/strict';
import {boletosDoMes,csv,custoDoItem,custoMaoDeObra,porEquipamento,horasPorCliente,fecharMes,FILTROS,porCliente,vigente} from '../src/domain/fechamento.mjs';

const contrato=(equipment_id,extra={})=>({equipment_id,client_id:'c',starts_on:'2026-12-01',ends_on:null,active:true,...extra});
const visita=(id,equipment_id,started_at,extra={})=>({id,equipment_id,client_id:'c',technician_id:'u',status:'finalized',started_at,service_types:{name:'Corretiva'},...extra});
const historico=(id,date,equipmentIds,extra={})=>({id,date,clientId:'c',clientName:'Cliente A',activities:['Preventiva'],equipmentIds,executorIds:[],...extra});
const fontes={clientes:[{id:'c',name:'Cliente A'},{id:'t',name:'Teste',auvo_id:'PCM-TEST-1'}],
 equipamentos:[{id:'e1',name:'Elevador 1',client_id:'c'},{id:'e2',name:'Elevador 2',client_id:'c'},{id:'e3',name:'Elevador 3',client_id:'c'},{id:'x',name:'Teste',auvo_id:'PCM-TEST-9'}],
 contratos:[contrato('e1'),contrato('e3'),contrato('x')],
 visitas:[visita('1','e1','2026-12-31T23:30:00-03:00'),visita('2','e2','2026-12-10T10:00:00-03:00',{parts_used:'=1+1'}),
  visita('3','e1','2027-01-01T00:30:00-03:00'),visita('4','x','2026-12-10T10:00:00-03:00'),visita('5','e1','2026-12-10T10:00:00-03:00',{status:'draft'})],
 importados:[historico('h','2026-12-10',['e1','e2']),historico('s','2026-12-11',[])],
 avisos:[{id:'a',status:'pending',service_date:'2026-12-20',client_id:'c',client_name:'Cliente A',message:'m'}]};

test('só o mês civil de Brasília, sem homologação nem rascunho',()=>{
 assert.deepEqual(fecharMes(fontes,'2026-12-01').itens.map(i=>i.id),['h-h','v-2','h-s','v-1']);
});
test('cobertura pelo contrato do equipamento na data',()=>{
 const {itens,semAtendimento,pendentes}=fecharMes(fontes,'2026-12-01'),de=id=>itens.find(i=>i.id===id);
 assert.equal(de('v-1').cobertura,'contrato');assert.equal(de('v-2').cobertura,'fora');
 assert.equal(de('h-h').cobertura,'parcial');assert.equal(de('h-s').cobertura,'indefinida');
 assert.equal(itens.filter(FILTROS.fora).length,3);assert.equal(de('h-h').repetido,true);
 assert.deepEqual(semAtendimento,[{equipamento:'Elevador 3',cliente:'Cliente A'}]);assert.equal(pendentes.length,1);
 assert.equal(porCliente(itens).length,1);assert.equal(porCliente(itens)[0].itens.length,4);
});
test('vigência',()=>{
 assert.equal(vigente(contrato('e1'),'2026-11-30'),false);
 assert.equal(vigente(contrato('e1',{active:false}),'2026-12-05'),false);
 assert.equal(vigente(contrato('e1',{active:false,ends_on:'2026-12-10'}),'2026-12-10'),true);
 assert.equal(vigente(contrato('e1',{ends_on:'2026-12-10'}),'2026-12-11'),false);
});
test('planilha não executa fórmula',()=>{
 assert.match(csv(fecharMes(fontes,'2026-12-01').itens),/"'=1\+1"/);
});

test('boletos do mês: casa só por CNPJ/CPF, sem cancelados, com o mês seguinte e sem afirmar cobrança',()=>{
 const f={contratos:[contrato('e1'),contrato('e2',{client_id:'d'}),contrato('e3',{client_id:'t'})],equipamentos:[],
  clientes:[{id:'c',name:'Cliente A',tax_document:'11.222.333/0001-81'},{id:'d',name:'Cliente B',tax_document:''},{id:'x',name:'Cliente C',tax_document:'11222333000181'},{id:'t',name:'Teste',auvo_id:'PCM-TEST-1'}]};
 const b=(numero,vencimento,x={})=>({id:numero,numero,pagador:{documento:'11222333000181'},valor_centavos:1,vencimento,estado:'emitido',situacao:'A_RECEBER',...x});
 const r=boletosDoMes(f,[{clienteId:'c'},{clienteId:'c'}],[b('1','2027-01-31'),b('2','2026-12-01'),b('3','2027-02-01'),b('4','2026-12-10',{situacao:'CANCELADO'}),b('5','2026-12-10',{estado:'recusado',situacao:null}),b('6','2026-12-10',{pagador:{documento:'99888777000166'}})],'2026-12-01');
 assert.deepEqual(r.map(c=>[c.id,c.atendimentos,c.contrato,c.semDocumento,c.documentoRepetido,c.boletos.map(x=>x.numero)]),
  [['d',0,true,true,false,[]],['c',2,true,false,true,['2','1']]]);
});

test('horas por cliente: sem horário ou exagerado fica de fora e é apontado, sem virar zero',()=>{
 const f={...fontes,visitas:[visita('1','e1','2026-12-02T08:00:00-03:00',{ended_at:'2026-12-02T10:30:00-03:00'}),
  visita('2','e1','2026-12-03T08:00:00-03:00'),visita('3','e1','2026-12-04T08:00:00-03:00',{ended_at:'2026-12-05T08:00:00-03:00'})],
  importados:[historico('h','2026-12-10',[],{startedAt:'2026-12-10T08:00:00-03:00',endedAt:'2026-12-10T09:00:00-03:00',executorIds:['u','v','v']}),
   historico('s','2026-12-11',[],{startedAt:'2026-12-11T08:00:00-03:00',endedAt:'2026-12-11T09:00:00-03:00'})]};
 const [g]=horasPorCliente(fecharMes(f,'2026-12-01').itens);
 assert.deepEqual([g.atendimentos,g.horas,g.semHorario,g.semExecutor,g.pessoas],[5,4.5,2,1,[['u',3.5],['v',1]]]);
 const r=custoMaoDeObra(g,{u:33.33,v:null},500);
 assert.equal(r.custo,11666);assert.equal(r.margem,38334);assert.equal(r.falta.length,3);
 assert.equal(custoMaoDeObra(g,{u:10,v:10}).margem,null);
 const custos={u:33.33,v:33.33},total=custoMaoDeObra(g,custos).custo;
 assert.equal(porEquipamento(g,custos).reduce((n,e)=>n+e.custo,0),total,'a soma por equipamento fecha no centavo');
 assert.equal(g.itens.reduce((n,i)=>n+(custoDoItem(i,custos)??0),0),total);
});

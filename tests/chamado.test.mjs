import test from 'node:test';
import assert from 'node:assert/strict';
import {urgencia,cadastroReal,sugerirCliente,sugerirEquipamento,textoDoChamado} from '../src/domain/chamado.mjs';

const cadastro={
 clientes:[{id:'a',name:'Condomínio Jardim das Palmeiras'},{id:'b',name:'Hotel Panorama'},{id:'c',name:'Construtora Ipatinga'},{id:'d',name:'Panorama Norte Ltda'},{id:'x',name:'Antigo',active:false},{id:'t',name:'Teste',auvo_id:'PCM-TEST-1'}],
 equipamentos:[{id:'a1',client_id:'a',name:'Elevador Social',asset_code:'347'},{id:'a2',client_id:'a',name:'Elevador Serviço',asset_code:'305/21'},{id:'c1',client_id:'c',name:'Elevador Cremalheira',asset_code:'884/24'},{id:'c2',client_id:'c',name:'Grua PP',asset_code:'MPG-001'},{id:'z',client_id:'c',name:'Grua velha',active:false}],
};
const real=cadastroReal(cadastro),cliente=m=>sugerirCliente(m,real);

test('urgência: risco a pessoas vem antes de parada, e parada negada não conta',()=>{
 assert.deepEqual(urgencia('Tem gente PRESA no elevador parado'),{nivel:'emergencia',termo:'presa'});
 assert.equal(urgencia('cheiro de fumaça na casa de máquinas').nivel,'emergencia');
 for(const m of ['o elevador parou','Grua está quebrada','não está funcionando','nao sobe'])assert.equal(urgencia(m).nivel,'parado',m);
 for(const m of ['O elevador não está parado, só faz barulho','não parou','qual o preço da preventiva?',''])assert.equal(urgencia(m).nivel,'normal',m);
});
test('homologação e inativos ficam fora do cadastro',()=>{
 assert.deepEqual(real.clientes.map(c=>c.id),['a','b','c','d']);
 assert.ok(!real.equipamentos.some(e=>e.id==='z'));
});
test('cliente por nome, palavra distintiva ou patrimônio; empate não escolhe',()=>{
 assert.equal(cliente('Bom dia, aqui é do Jardim das Palmeiras').clienteId,'a');
 assert.equal(cliente('pessoal da Ipatinga ligando').clienteId,'c');
 assert.equal(cliente('aqui do Hotel Panorama').clienteId,'b');
 assert.deepEqual(cliente('aqui do Panorama'),{clienteId:null,candidatos:['b','d']});
 assert.equal(cliente('o 884/24 parou').clienteId,'c');
 assert.equal(cliente('patrimônio 347 com porta travada').clienteId,'a');
 assert.deepEqual(cliente('sou do apartamento 347'),{clienteId:null,candidatos:[]});
 assert.deepEqual(cliente('do hotel, o condomínio e a construtora'),{clienteId:null,candidatos:[]});
 assert.deepEqual(cliente('Jardim das Palmeiras, o 884/24 parou'),{clienteId:null,candidatos:['a','c']});
});
test('equipamento só quando é inequívoco',()=>{
 const eq=(m,c)=>sugerirEquipamento(m,real.equipamentos,c);
 assert.equal(eq('elevador social parado','a'),'a1');
 assert.equal(eq('o de serviço travou','a'),'a2');
 assert.equal(eq('o elevador parou','a'),null);
 assert.equal(eq('a grua parou','c'),'c2');
 assert.equal(eq('o elevador parou','c'),'c1');
 assert.equal(eq('patrimônio 305/21','a'),'a2');
 assert.equal(eq('a grua parou','a'),null);
 assert.equal(eq('parou','b'),null);
});
test('texto do encaixe marca a urgência e cabe no limite',()=>{
 assert.equal(textoDoChamado({nivel:'parado',cliente:'Alfa',equipamento:'Grua',mensagem:'parou\n hoje'}),'PARADO · Alfa — Grua · parou hoje');
 assert.equal(textoDoChamado({nivel:'normal',cliente:'',equipamento:'',mensagem:'oi'}),'Chamado · Cliente a confirmar · oi');
 assert.equal(textoDoChamado({nivel:'emergencia',cliente:'Alfa',equipamento:'',mensagem:'x'.repeat(500)}).length,200);
});

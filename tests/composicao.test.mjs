import test from 'node:test';
import assert from 'node:assert/strict';
import {calcular,totalLinha,lerQuantidade,lerPercentual,documentoValores} from '../src/domain/composicao.mjs';
import {CASOS} from './_composicao-casos.mjs';

const itens=caso=>caso.itens.map(([quantity,unit_cents,cost_cents])=>({quantity,unit_cents,cost_cents}));
test('o cálculo da tela é o mesmo do banco',()=>{
 for(const c of CASOS){const r=calcular(itens(c),c.tipo,c.desconto);
  assert.deepEqual([r.subtotal,r.desconto,r.total,r.custo],[c.subtotal,c.desc,c.total,c.custo],c.nome);assert.equal(r.erro,null,c.nome)}
});
test('margem, resultado e avisos',()=>{
 const r=calcular([{quantity:'1',unit_cents:8500,cost_cents:5000}],'reais',0);
 assert.equal(r.resultado,3500);assert.equal(r.margem.toFixed(1),'41.2');assert.equal(r.semValor,0);assert.equal(r.semCusto,0);
 const p=calcular([{quantity:'1',unit_cents:null,cost_cents:null}],'reais',0);
 assert.equal(p.semValor,1);assert.equal(p.semCusto,1);assert.equal(p.margem,null);
 assert.match(calcular([{quantity:'1',unit_cents:100}],'reais',101).erro,/maior que o subtotal/);
 assert.match(calcular([{quantity:'0',unit_cents:100}],'reais',0).erro,/quantidade/);
});
test('quantidade e percentual digitados em português',()=>{
 assert.equal(lerQuantidade('2,5'),'2.5');assert.equal(lerQuantidade('1.234,567'),'1234.567');assert.equal(lerQuantidade('10'),'10');assert.equal(lerQuantidade('0.333'),'0.333');
 for(const x of ['','0','-1','1,2345','abc','1e3'])assert.equal(lerQuantidade(x),null,x);
 assert.equal(lerPercentual('10,5'),1050);assert.equal(lerPercentual('100'),10000);assert.equal(lerPercentual(''),0);
 for(const x of ['101','-1','1,234','x'])assert.equal(lerPercentual(x),null,x);
 assert.equal(totalLinha('1.005',100),101);assert.equal(totalLinha('1',null),null);
});
test('o documento do cliente nunca leva custo, margem, observação interna ou categoria',()=>{
 // Mesmo que o servidor mandasse a mais, só passa o que está na lista.
 const linha={ref:'visit:1',subtotal_cents:8500,discount_cents:500,total_cents:8000,cost_cents:5000,margem:41,note:'interno',
  items:[{description:'Peça',quantity:'1.000',unit:'Unidade',unit_cents:8500,total_cents:8500,cost_cents:5000,note:'fornecedor X',category_name:'Peças'}]};
 for(const modo of ['total','discriminado']){
  const texto=JSON.stringify(documentoValores([linha],modo));
  for(const proibido of ['cost','custo','margem','5000','interno','fornecedor','Peças','category','note'])assert.ok(!texto.includes(proibido),modo+': '+proibido);
 }
 assert.deepEqual(documentoValores([linha],'sem'),[]);
 assert.equal(documentoValores([linha],'total')[0].itens.length,0);
 assert.equal(documentoValores([linha],'discriminado')[0].itens[0].detalhe,'1 Unidade × R$ 85,00');
 assert.equal(documentoValores([linha],'discriminado')[0].total,'R$ 80,00');
 assert.equal(documentoValores([{ref:'x',total_cents:null,items:[]}],'total')[0].total,'não informado');
});

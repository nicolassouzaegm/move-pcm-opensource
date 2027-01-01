import test from 'node:test';
import assert from 'node:assert/strict';
import {custoViagem,numero,ratear} from '../src/domain/viagem.mjs';

test('número em português; vazio não é zero e texto inválido não passa',()=>{
 assert.deepEqual(['1.234,56','12,5','6.29','', 'abc','1,2,3'].map(numero),[1234.56,12.5,6.29,null,NaN,NaN]);
});

test('rateio não perde nem cria centavo',()=>{
 assert.deepEqual(ratear(100,[1,1,1]),[34,33,33]);
 assert.deepEqual(ratear(101,[3,1]),[76,25]);
 assert.deepEqual(ratear(10,[0,0]),[5,5]);
});

const base={km:200,kmPorLitro:10,litro:6,desgasteKm:0.5,pedagio:30,alimentacao:60,hospedagem:null,outros:null,horasViagem:3,custosHora:[40,25],
 atendimentos:[{nome:'A',horas:2,receita:1000},{nome:'B',horas:1,receita:null}]};

test('cada despesa entra uma vez; deslocamento e execução ficam separados',()=>{
 const r=custoViagem(base);
 assert.equal(r.viagem,12000+10000+3000+6000+19500);
 assert.equal(r.itens[0].viagem+r.itens[1].viagem,r.viagem);
 assert.deepEqual(r.itens.map(i=>i.execucao),[13000,6500]);
 assert.equal(r.itens[0].margem,100000-r.itens[0].total);
 assert.equal(r.itens[1].margem,null);
 assert.deepEqual(r.faltando,[]);
});

test('o que falta é nomeado e marca a conta como incompleta',()=>{
 const r=custoViagem({...base,litro:null,custosHora:[]});
 assert.deepEqual(r.faltando,['custo por hora da equipe','preço do litro']);
 assert.equal(r.linhas[0][1],0);
 assert.ok(r.itens.every(i=>!i.completo));
});

test('deslocamento por cliente não inclui execução e aponta o que ficou sem cliente',async()=>{
 const {deslocamentoPorCliente}=await import('../src/domain/viagem.mjs');
 const r=deslocamentoPorCliente([
  {total_cents:40000,content:{linhas:[['Combustível',12000],['Pedágios',3000]],itens:[{cliente:'a',viagem:10000,total:30000},{viagem:5000,total:10000}]}},
  {total_cents:2000,content:{itens:[{total:2000}]}},
 ]);
 assert.deepEqual([...r.porCliente],[['a',10000]]);assert.equal(r.semCliente,7000);
});

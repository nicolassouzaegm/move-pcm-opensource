import test from 'node:test';
import assert from 'node:assert/strict';
import {buscar,modelos} from '../src/domain/solucoes.mjs';

const eq=[{id:'a',manufacturer_model:'Fabricante X  100'},{id:'b',manufacturer_model:'fabricante x 100'},{id:'c',manufacturer_model:'Outro 2'},{id:'d',manufacturer_model:null}];
const r=(id,data,equipamentos,x)=>({id,origem:'pcm',data,tarefa:null,clientId:'k',equipamentos,falha:null,servico:null,pecas:null,necessarias:null,pendencia:null,...x});
const regs=[r('1','2026-01-05',['a'],{falha:'Porta não fecha',servico:'Ajuste do operador'}),r('2','2026-03-01',['c'],{servico:'Troca do contato da porta'}),r('3','2026-02-01',['b'],{pecas:'contator'}),r('4','2026-04-01',['a'],{})];

test('modelos sem repetição e sem vazio',()=>assert.deepEqual(modelos(eq).map(m=>m.chave),['fabricante x 100','outro 2']));
test('sem filtro não lista; todas as palavras, sem acento; mais recente primeiro',()=>{
 assert.deepEqual(buscar(regs,eq,{termo:'  '}),[]);
 assert.deepEqual(buscar(regs,eq,{termo:'PORTA'}).map(x=>x.id),['2','1']);
 assert.deepEqual(buscar(regs,eq,{termo:'porta nao'}).map(x=>x.id),['1']);
});
test('filtro por modelo junta grafias e ignora registro sem texto',()=>{
 assert.deepEqual(buscar(regs,eq,{modelo:'fabricante x 100'}).map(x=>x.id),['3','1']);
});

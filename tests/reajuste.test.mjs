import test from 'node:test';
import assert from 'node:assert/strict';
import {limiteDoAviso,percentual,reajustar} from '../src/domain/reajuste.mjs';

test('índice aceita vírgula e negativo; texto ilegível não vira zero',()=>{
 assert.deepEqual(['4,62','-0.35','10 %','','x','1,23456'].map(percentual),[4.62,-0.35,10,null,null,null]);
});
test('novo valor em centavos exatos',()=>{
 assert.deepEqual(reajustar(125000,4.62),{novo:130775,diferenca:5775});
 assert.deepEqual(reajustar(100,0.5),{novo:101,diferenca:1});
 assert.deepEqual(reajustar(100000,-0.35),{novo:99650,diferenca:-350});
});
test('data limite do aviso atravessa o ano',()=>{
 assert.equal(limiteDoAviso('2027-01-15',30),'2026-12-16');
});

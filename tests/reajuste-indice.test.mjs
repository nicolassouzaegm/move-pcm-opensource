import test from 'node:test';
import assert from 'node:assert/strict';
import {acumulado12,maisFavoravel,noMesDoReajuste,proximoReajuste} from '../src/domain/reajuste.mjs';

const serie=Array.from({length:14},(_,i)=>{const d=new Date(Date.UTC(2025,9+i,1));return {data:d.toISOString().slice(0,10).split('-').reverse().join('/'),valor:'1'}});
test('mês do reajuste, 12 meses acumulados e índice mais alto',()=>{
 assert.equal(proximoReajuste('2024-02-29'),'2025-02-28');
 assert.equal(noMesDoReajuste('2025-12-31','2026-12-01'),true);
 assert.equal(noMesDoReajuste('2026-01-01','2026-12-31'),false);
 assert.deepEqual(acumulado12(serie,'2026-12-10'),{pct:12.6825,de:'2025-12',ate:'2026-11'});
 assert.equal(acumulado12(serie.slice(0,8),'2026-12-10'),null);
 assert.equal(maisFavoravel([{pct:4},{pct:6},{pct:5}]).pct,6);
});

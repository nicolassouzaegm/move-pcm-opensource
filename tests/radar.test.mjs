import test from 'node:test';
import assert from 'node:assert/strict';
import {resumoRadar} from '../src/financeiro/radar.ts';

const c=(id,vencimento,valor_centavos,extra={})=>({id,codigo:'',beneficiario:'x',valor_centavos,vencimento,observacao:'',pago_em:null,removido_em:null,...extra});
test('separa vencidas, próximos dias, pagas e sem valor',()=>{
 const r=resumoRadar([c(1,'2026-01-09',100),c(2,'2026-01-10',250),c(3,'2026-01-17',null),c(4,'2026-01-18',999),c(5,'2026-01-01',500,{pago_em:'2026-01-02'}),c(6,'2026-01-01',7,{removido_em:'2026-01-02'})],'2026-01-10','2026-01-17');
 assert.deepEqual(r.vencidas,{quantidade:1,total:100});assert.deepEqual(r.semana,{quantidade:2,total:250});
 assert.equal(r.semValor,1);assert.deepEqual(r.abertas.map(x=>x.id),[1,2,3,4]);assert.deepEqual(r.pagas.map(x=>x.id),[5]);
});

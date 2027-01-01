import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

let db,cliente;
before(async()=>{db=await montarBanco();await semear(db,[]);cliente=(await db.query('select id from public.clients limit 1')).rows[0].id});
after(()=>db.close());
const como=async(uid,q,p=[])=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role authenticated`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const aplicar=(uid,antigo,data)=>como(uid,'select public.pcm_apply_adjustment($1,$2,$3,$4,$5) as novo',[cliente,antigo,'IPCA',4.62,data]);

test('só a gestão guarda e aplica, uma vez por aniversário',async()=>{
 await assert.rejects(como(u.tecnico,'select public.pcm_set_contract_price($1,100000,$2)',[cliente,'2025-01-10']),/Acesso restrito/);
 await assert.rejects(como(u.tecnico,'select * from public.pcm_contract_prices()'),/Acesso restrito/);
 await como(u.gestor,'select public.pcm_set_contract_price($1,100000,$2)',[cliente,'2025-01-10']);
 await assert.rejects(como(u.gestor,'select * from public.contract_prices'),/permission denied/);
 await assert.rejects(aplicar(u.tecnico,100000,'2026-01-10'),/Acesso restrito/);
 await assert.rejects(aplicar(u.gestor,99999,'2026-01-10'),/valor mudou/);
 await assert.rejects(aplicar(u.gestor,100000,'2099-01-10'),/mês do reajuste/);
 assert.equal(Number((await aplicar(u.gestor,100000,'2026-01-10'))[0].novo),104620);
 await assert.rejects(aplicar(u.gestor,104620,'2026-01-10'),/mês do reajuste/);
 assert.equal((await como(u.gestor,'select * from public.pcm_contract_prices()'))[0].last_index,'IPCA');
 await db.exec(await readFile(new URL('../docs/sql/060-reajuste-contrato-retorno.sql',import.meta.url),'utf8'));
});

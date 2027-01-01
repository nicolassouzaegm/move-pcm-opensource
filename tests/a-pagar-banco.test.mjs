import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

let db;
before(async()=>{db=await montarBanco();await semear(db,[])});
after(()=>db.close());
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const C='7'.repeat(44);
const guardar=(uid,cod=C,quem='Fornecedor fictício',valor=12345,venc='2026-02-10',papel)=>como(uid,'select public.fin_a_pagar_guardar($1,$2,$3,$4) id',[cod,quem,valor,venc],papel).then(r=>Number(r[0].id));
const marcar=(uid,id,acao,data=null)=>como(uid,'select public.fin_a_pagar_marcar($1,$2,$3)',[id,acao,data]);

test('não repete título, nem depois de pago; remover libera o código',async()=>{
 const id=await guardar(u.gestor);
 await assert.rejects(guardar(u.gestor),/já está no radar/);
 await assert.rejects(marcar(u.gestor,id,'pago','2999-01-01'),/até hoje/);
 await marcar(u.gestor,id,'pago','2026-02-09');
 await assert.rejects(guardar(u.gestor),/já está no radar/);
 await assert.rejects(marcar(u.gestor,id,'pago','2026-02-09'),/mudou/);
 await assert.rejects(marcar(u.gestor,id,'remover'),/mudou/,'pago não se remove sem reabrir');
 await marcar(u.gestor,id,'reabrir');await marcar(u.gestor,id,'remover');
 await guardar(u.gestor);
 await guardar(u.gestor,'','Aluguel fictício',5000);
 await assert.rejects(guardar(u.gestor,'','aluguel FICTÍCIO',5000),/conta igual/);
 await guardar(u.gestor,'','Aluguel fictício',5000,'2026-03-10');
});
test('só quem tem acesso ao financeiro',async()=>{
 for(const uid of [u.tecnico,u.inativo]){
  await assert.rejects(guardar(uid,'1'.repeat(44)),/Acesso restrito/);
  await assert.rejects(marcar(uid,1,'remover'),/Acesso restrito/);
  assert.equal((await como(uid,'select count(*)::int n from public.fin_a_pagar'))[0].n,0);
 }
 await assert.rejects(guardar('','2'.repeat(44),'x',1,'2026-01-01','anon'),/permission denied/);
 await assert.rejects(como(u.gestor,'delete from public.fin_a_pagar'),/permission denied/);
});
test('o retorno remove o que a migração criou',async()=>{
 await db.exec(await readFile(new URL('../docs/sql/051-contas-a-pagar-retorno.sql',import.meta.url),'utf8'));
 assert.equal((await db.query("select count(*)::int n from pg_tables where tablename='fin_a_pagar'")).rows[0].n,0);
});

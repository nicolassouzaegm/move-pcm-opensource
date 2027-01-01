import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

let db,cliente;
before(async()=>{db=await montarBanco();await semear(db,[]);cliente=(await db.query("insert into public.clients(name) values('Cliente fictício faturado') returning id")).rows[0].id});
after(()=>db.close());
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const marcar=(uid,itens,ref='NF 1',papel)=>como(uid,"select public.pcm_mark_billed($1,'2026-01-01',$2,$3) id",[cliente,itens,ref],papel).then(r=>r[0].id);
const desfazer=(uid,id,motivo)=>como(uid,'select public.pcm_void_billing_mark($1,$2)',[id,motivo]);

test('um atendimento não é marcado duas vezes; desfazer exige motivo e libera',async()=>{
 const id=await marcar(u.gestor,['v-101','v-102']);
 await assert.rejects(marcar(u.gestor,['v-102','v-103']),/já está marcado/);
 await marcar(u.gestor,['v-103'],'NF 2');
 await assert.rejects(marcar(u.gestor,['v-104'],' '),/nota ou do boleto/);
 await assert.rejects(marcar(u.gestor,[]),/Nenhum atendimento/);
 await assert.rejects(desfazer(u.gestor,id,''),/motivo/);
 await desfazer(u.gestor,id,'nota cancelada');
 await assert.rejects(desfazer(u.gestor,id,'outra vez'),/já desfeita/);
 await marcar(u.gestor,['v-102'],'NF 3');
});
test('só o gestor; a marcação não muda nem some',async()=>{
 for(const uid of [u.tecnico,u.inativo]){
  await assert.rejects(marcar(uid,['v-109']),/Acesso restrito/);
  await assert.rejects(desfazer(uid,1,'x'),/Acesso restrito/);
  assert.equal((await como(uid,'select count(*)::int n from public.billing_marks'))[0].n,0);
 }
 await assert.rejects(marcar('',['v-109'],'NF','anon'),/permission denied/);
 await assert.rejects(como(u.gestor,'delete from public.billing_marks'),/permission denied/);
 await assert.rejects(db.query("update public.billing_marks set reference='x'"),/não pode ser alterada/);
 await assert.rejects(db.query('delete from public.billing_marks'),/não pode ser alterada/);
});
test('o retorno remove o que a migração criou',async()=>{
 await db.exec(await readFile(new URL('../docs/sql/050-faturado-retorno.sql',import.meta.url),'utf8'));
 assert.equal((await db.query("select count(*)::int n from pg_tables where tablename='billing_marks'")).rows[0].n,0);
});

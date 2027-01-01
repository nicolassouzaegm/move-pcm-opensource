import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

let db;
before(async()=>{db=await montarBanco();await semear(db,['inspection_documents'])});
after(()=>db.close());
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const c={cliente:'Prédio fictício',equipamento:'Elevador fictício',data:'2026-01-10',itens:[]};
const registrar=(uid,draft,conteudo=c,papel)=>como(uid,'select public.pcm_register_inspection($1,$2) r',[draft,conteudo],papel).then(x=>x[0].r);

test('número único por inspeção, revisão só quando o conteúdo muda',async()=>{
 const a=await registrar(u.gestor,A);assert.equal(a.sequencia,1);assert.equal(a.revisao,0);
 assert.deepEqual(await registrar(u.gestor,A),a,'repetir não duplica');
 assert.deepEqual(await registrar(u.gestor,A,{...c,conclusao:'ajustada'}),{...a,revisao:1});
 assert.deepEqual(await registrar(u.gestor,B),{...a,sequencia:2},'outra inspeção recebe outro número');
 assert.deepEqual(await registrar(u.gestor,A,c),{...a,revisao:2},'voltar ao texto antigo é uma revisão nova');
});
test('só o gestor; nada muda depois',async()=>{
 await assert.rejects(registrar(u.gestor,B,{data:'2026-01-10'}),/Informe cliente/);
 for(const uid of [u.tecnico,u.inativo]){
  await assert.rejects(registrar(uid,B),/Acesso restrito/);
  assert.equal((await como(uid,'select count(*)::int n from public.inspection_documents'))[0].n,0);
 }
 await assert.rejects(registrar('',B,c,'anon'),/permission denied/);
 await assert.rejects(como(u.gestor,'delete from public.inspection_documents'),/permission denied/);
 await assert.rejects(db.query("update public.inspection_documents set client='x'"),/não pode ser alterada/);
});
test('o retorno remove o que a migração criou',async()=>{
 await db.exec(await readFile(new URL('../docs/sql/047-inspecao-numerada-retorno.sql',import.meta.url),'utf8'));
 assert.equal((await db.query("select count(*)::int n from pg_tables where tablename='inspection_documents'")).rows[0].n,0);
});

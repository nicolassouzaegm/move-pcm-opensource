import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

let db;
before(async()=>{db=await montarBanco();await semear(db,['safety_documents'])});
after(()=>db.close());
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const apr={apr:{local:'Prédio fictício',atividade:'Troca de cabo fictícia',data:'2026-01-10'},pessoas:[]};
const guardar=(uid,c=apr,papel)=>como(uid,'select public.pcm_save_apr($1)',[c],papel);
const total=uid=>como(uid,'select count(*)::int n from public.safety_documents').then(r=>r[0].n);

test('só o gestor guarda e lê; repetida é recusada e nada muda depois',async()=>{
 await guardar(u.gestor);
 await assert.rejects(guardar(u.gestor),/já está guardada/);
 await assert.rejects(guardar(u.gestor,{apr:{data:'2026-01-10'}}),/Informe local/);
 for(const uid of [u.tecnico,u.inativo]){await assert.rejects(guardar(uid),/Acesso restrito/);assert.equal(await total(uid),0)}
 assert.equal(await total(u.gestor),1);
 await assert.rejects(guardar('',apr,'anon'),/permission denied/);
 await assert.rejects(como(u.gestor,'delete from public.safety_documents'),/permission denied/);
 await assert.rejects(db.query("update public.safety_documents set place='x'"),/não pode ser alterada/);
});
test('o retorno remove o que a migração criou',async()=>{
 await db.exec(await readFile(new URL('../docs/sql/046-apr-guardada-retorno.sql',import.meta.url),'utf8'));
 assert.equal((await db.query("select count(*)::int n from pg_tables where tablename='safety_documents'")).rows[0].n,0);
});

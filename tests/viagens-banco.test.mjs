import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

let db;
before(async()=>{db=await montarBanco();await semear(db,['trip_records'])});
after(()=>db.close());
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const guardar=(uid,titulo='Viagem fictícia',total=24000,papel)=>como(uid,"select public.pcm_save_trip('2026-01-10',$1,$2,'{}') id",[titulo,total],papel).then(r=>Number(r[0].id));
const anular=(uid,id)=>como(uid,'select public.pcm_void_trip($1)',[id]);

test('não repete, anula uma vez e nada muda depois',async()=>{
 const id=await guardar(u.gestor);
 await assert.rejects(guardar(u.gestor,'viagem FICTÍCIA'),/já está guardada/);
 await assert.rejects(guardar(u.gestor,' '),/descrição/);
 await anular(u.gestor,id);await assert.rejects(anular(u.gestor,id),/já anulada/);
 await guardar(u.gestor);
 await assert.rejects(db.query("update public.trip_records set title='x'"),/não pode ser alterada/);
 await assert.rejects(como(u.gestor,'delete from public.trip_records'),/permission denied/);
});
test('só o gestor',async()=>{
 for(const uid of [u.tecnico,u.inativo]){
  await assert.rejects(guardar(uid,'x',1),/Acesso restrito/);await assert.rejects(anular(uid,1),/Acesso restrito/);
  assert.equal((await como(uid,'select count(*)::int n from public.trip_records'))[0].n,0);
 }
 await assert.rejects(guardar('','x',1,'anon'),/permission denied/);
});
test('o retorno remove o que a migração criou',async()=>{
 await db.exec(await readFile(new URL('../docs/sql/056-comprovantes-viagem-retorno.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../docs/sql/055-viagens-retorno.sql',import.meta.url),'utf8'));
 assert.equal((await db.query("select count(*)::int n from pg_tables where tablename='trip_records'")).rows[0].n,0);
});

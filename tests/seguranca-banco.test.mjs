import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

const sql=n=>readFile(new URL('../docs/sql/'+n,import.meta.url),'utf8');
let db;
before(async()=>{db=await montarBanco();await semear(db,['safety_records'])});
after(()=>db.close());
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const um=(...a)=>como(...a).then(r=>Object.values(r[0]??{})[0]);
const lancar=(uid,pessoa,tipo='aso',titulo='Registro fictício')=>um(uid,"select public.pcm_add_safety_record($1,$2,$3,'2026-01-10','2027-01-10')",[pessoa,tipo,titulo]);

test('cada pessoa vê só o que é seu, confirma uma vez e nada é apagado',async()=>{
 const id=await lancar(u.gestor,u.tecnico);
 await assert.rejects(lancar(u.gestor,u.tecnico),/já foi lançado/);
 assert.equal(await um(u.tecnico,'select count(*)::int from public.safety_records'),1);
 assert.equal(await um(u.outro,'select count(*)::int from public.safety_records'),0);
 assert.equal(await um(u.inativo,'select count(*)::int from public.safety_records'),0);
 await assert.rejects(um(u.outro,'select public.pcm_acknowledge_safety_record($1)',[id]),/Não há confirmação/);
 await um(u.tecnico,'select public.pcm_acknowledge_safety_record($1)',[id]);
 await assert.rejects(um(u.tecnico,'select public.pcm_acknowledge_safety_record($1)',[id]),/Não há confirmação/);
 await assert.rejects(um(u.gestor,"select public.pcm_void_safety_record($1,' ')",[id]),/motivo/);
 await um(u.gestor,"select public.pcm_void_safety_record($1,'Data errada')",[id]);
 await assert.rejects(db.query("update public.safety_records set note='x'"),/não pode ser alterado/);
 await assert.rejects(db.query('delete from public.safety_records'),/não pode ser alterado/);
 // Anulado, o mesmo lançamento pode ser refeito.
 await lancar(u.gestor,u.tecnico);
});
test('só o gestor grava',async()=>{
 for(const uid of [u.tecnico,u.inativo]){
  await assert.rejects(lancar(uid,u.tecnico,'epi','Luva'),/Acesso restrito/);
  await assert.rejects(como(uid,'delete from public.safety_records'),/permission denied/);
 }
 await assert.rejects(como('','select * from public.safety_records',[],'anon'),/permission denied/);
 await assert.rejects(lancar(u.gestor,u.inativo),/Pessoa indisponível/);
});
test('o retorno remove o que a migração criou',async()=>{
 // As 064 e 053 dependem desta tabela: os retornos vêm antes.
 await db.exec(await sql('064-epi-solicitacoes-retorno.sql'));
 assert.equal((await db.query("select to_regclass('public.epi_requests') r")).rows[0].r,null);
 await db.exec(await sql('053-anexo-seguranca-retorno.sql'));
 await db.exec(await sql('043-seguranca-trabalho-retorno.sql'));
 assert.equal((await db.query("select count(*)::int n from pg_tables where tablename='safety_records'")).rows[0].n,0);
});

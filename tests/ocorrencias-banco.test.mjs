import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

const sql=n=>readFile(new URL('../docs/sql/'+n,import.meta.url),'utf8');
let db;
before(async()=>{db=await montarBanco();await semear(db,['safety_incidents'])});
after(()=>db.close());
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const um=(...a)=>como(...a).then(r=>Object.values(r[0]??{})[0]);
const relatar=(uid,texto='Escada fictícia sem apoio antiderrapante',data='2026-01-10')=>um(uid,"select public.pcm_report_incident($1,'condicao_insegura','Casa de máquinas fictícia',$2)",[data,texto]);
const total='select count(*)::int from public.safety_incidents';

test('técnico relata e vê só o que é seu; gestor vê tudo e encerra uma vez',async()=>{
 const id=await relatar(u.tecnico);
 await assert.rejects(relatar(u.tecnico),/já foi registrada/);
 await assert.rejects(relatar(u.tecnico,'Outra condição fictícia descrita','2999-01-01'),/futura/);
 assert.equal(await um(u.tecnico,total),1);
 assert.equal(await um(u.outro,total),0);
 assert.equal(await um(u.gestor,total),1);
 await assert.rejects(um(u.tecnico,"select public.pcm_close_incident($1,'feito')",[id]),/Acesso restrito/);
 await assert.rejects(um(u.gestor,"select public.pcm_close_incident($1,' ')",[id]),/providência/);
 await um(u.gestor,"select public.pcm_close_incident($1,'Escada trocada')",[id]);
 await assert.rejects(um(u.gestor,"select public.pcm_close_incident($1,'de novo')",[id]),/uma vez/);
 await assert.rejects(db.query("update public.safety_incidents set description='outra descrição qualquer'"),/não pode ser alterada/);
 await assert.rejects(db.query('delete from public.safety_incidents'),/não pode ser alterada/);
});
test('inativo e visitante não entram; ninguém grava direto na tabela',async()=>{
 await assert.rejects(relatar(u.inativo,'Relato de pessoa inativa fictícia'),/Acesso restrito/);
 assert.equal(await um(u.inativo,total),0);
 await assert.rejects(como('',total,[],'anon'),/permission denied/);
 await assert.rejects(como(u.gestor,'delete from public.safety_incidents'),/permission denied/);
});
test('o retorno remove o que a migração criou',async()=>{
 await db.exec(await sql('044-ocorrencias-retorno.sql'));
 assert.equal((await db.query("select count(*)::int n from pg_tables where tablename='safety_incidents'")).rows[0].n,0);
});

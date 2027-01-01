import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

const sql=n=>readFile(new URL('../docs/sql/'+n,import.meta.url),'utf8');
let db;
before(async()=>{db=await montarBanco();await semear(db,['tools','tool_movements'])});
after(()=>db.close());
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const um=(...a)=>como(...a).then(r=>Object.values(r[0]??{})[0]);
const criar=code=>um(u.gestor,"select public.pcm_save_tool(null,$1,'Ferramenta fictícia','',null)",[code]);
const mover=(uid,f,kind,de,para,nota='')=>um(uid,"select public.pcm_move_tool($1,$2,$3,$4,'boa',$5)",[f,kind,de,para,nota]);

test('entrega, aceite, transferência, perda, recuperação e devolução',async()=>{
 const f=await criar('fer-001');
 const m=await mover(u.gestor,f,'entrega',null,u.tecnico);
 await assert.rejects(mover(u.gestor,f,'entrega',null,u.tecnico),/responsável mudou/);
 await assert.rejects(um(u.outro,'select public.pcm_accept_tool($1)',[m]),/Não há termo/);
 await um(u.tecnico,'select public.pcm_accept_tool($1)',[m]);
 await assert.rejects(um(u.tecnico,'select public.pcm_accept_tool($1)',[m]),/Não há termo/);
 assert.equal(await um(u.tecnico,'select count(*)::int from public.tools'),1);
 assert.equal(await um(u.outro,'select count(*)::int from public.tools'),0);
 await mover(u.gestor,f,'transferencia',u.tecnico,u.outro);
 assert.equal(await um(u.tecnico,'select count(*)::int from public.tools'),0);
 assert.equal(await um(u.tecnico,'select count(*)::int from public.tool_movements'),2);
 await assert.rejects(mover(u.gestor,f,'perda',u.outro,null),/incompatível/);
 await mover(u.gestor,f,'perda',u.outro,null,'Relato fictício');
 assert.equal(await um(u.gestor,'select holder_id from public.tools where id=$1',[f]),u.outro);
 await assert.rejects(mover(u.gestor,f,'devolucao',u.outro,null),/incompatível/);
 // Recuperada volta para o estoque.
 await mover(u.gestor,f,'recuperacao',u.outro,null);
 assert.equal(await um(u.gestor,'select holder_id from public.tools where id=$1',[f]),null);
 await mover(u.gestor,f,'entrega',null,u.tecnico);
 await assert.rejects(um(u.gestor,"select public.pcm_save_tool($1,'FER-001','x','',null,false)",[f]),/devolução/);
});
test('só o gestor grava e o histórico não muda nem para o dono do banco',async()=>{
 const f=await criar('FER-002');
 for(const uid of [u.tecnico,u.inativo]){
  await assert.rejects(mover(uid,f,'entrega',null,u.tecnico),/Acesso restrito/);
  await assert.rejects(um(uid,"select public.pcm_save_tool(null,'FER-9','x','',null)"),/Acesso restrito/);
  await assert.rejects(como(uid,'update public.tools set holder_id=null'),/permission denied/);
 }
 await assert.rejects(como('','select * from public.tools',[],'anon'),/permission denied/);
 await assert.rejects(mover(u.gestor,f,'entrega',null,u.inativo),/Pessoa indisponível/);
 await assert.rejects(db.query("update public.tool_movements set note='x'"),/histórico/);
 await assert.rejects(db.query('delete from public.tool_movements'),/histórico/);
});
test('o retorno remove o que a migração criou',async()=>{
 // A 049 depende destas tabelas: o retorno dela vem antes.
 await db.exec(await sql('049-foto-ferramenta-retorno.sql'));
 await db.exec(await sql('042-ferramentas-retorno.sql'));
 assert.equal((await db.query("select count(*)::int n from pg_tables where tablename like 'tool%'")).rows[0].n,0);
});

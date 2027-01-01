import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

const sql=n=>readFile(new URL('../docs/sql/'+n,import.meta.url),'utf8');
let db;
before(async()=>{db=await montarBanco();await semear(db,['plan_day_items'])});
after(()=>db.close());
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const marcar=(uid,id,dia,nota='',tecnico=null)=>como(uid,'select public.pcm_set_plan_item($1,$2,$3,$4)',[id,dia,nota,tecnico]);
const ver=uid=>como(uid,'select id from public.plan_day_items order by id').then(r=>r.map(x=>x.id));
const hoje=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());

test('gestor marca, remarca e tira; técnico vê só o que é dele ou de todos',async()=>{
 await marcar(u.gestor,'e-1',hoje,'Encaixe fictício');
 await marcar(u.gestor,'e-2',hoje,'Só do outro',u.outro);
 await marcar(u.gestor,'e-3','2020-01-01','Antigo');
 await marcar(u.gestor,'t-'+u.outro,hoje,'',u.tecnico);
 assert.deepEqual(await ver(u.tecnico),['e-1','t-'+u.outro]);
 assert.deepEqual(await ver(u.outro),['e-1','e-2']);
 assert.equal((await ver(u.gestor)).length,4);
 assert.deepEqual(await ver(u.inativo),[]);
 await marcar(u.gestor,'e-1','2099-01-01','Encaixe fictício');
 assert.equal((await ver(u.gestor)).length,4);
 await marcar(u.gestor,'e-1',null);
 assert.deepEqual(await ver(u.tecnico),['t-'+u.outro]);
});
test('técnico, desativado e visitante não gravam',async()=>{
 for(const uid of [u.tecnico,u.inativo]){
  await assert.rejects(marcar(uid,'e-9',hoje,'x'),/Acesso restrito/);
  await assert.rejects(marcar(uid,'e-2',null),/Acesso restrito/);
  for(const q of [`insert into public.plan_day_items(id,day,note,updated_by) values('e-9',now(),'x','${uid}')`,'update public.plan_day_items set day=now()','delete from public.plan_day_items'])
   await assert.rejects(como(uid,q),/permission denied/);
 }
 await assert.rejects(como('','select * from public.plan_day_items',[],'anon'),/permission denied/);
 await assert.rejects(como('',"select public.pcm_set_plan_item('e-9',null)",[],'anon'),/permission denied/);
});
test('entrada inválida é recusada e o retorno remove só o que a migração criou',async()=>{
 await assert.rejects(marcar(u.gestor,'qualquer',hoje),/check constraint/);
 await assert.rejects(marcar(u.gestor,'e-4',hoje,''),/check constraint/);
 await assert.rejects(marcar(u.gestor,'e-4',hoje,'x',u.gestor),/Técnico indisponível/);
 const contar=()=>db.query("select (select count(*) from pg_tables where schemaname='public') t,(select count(*) from pg_proc where pronamespace='public'::regnamespace) f").then(r=>r.rows[0]);
 const antes=await contar();
 await db.exec(await sql('041-plano-do-dia-retorno.sql'));
 const depois=await contar();
 assert.deepEqual([Number(antes.t)-Number(depois.t),Number(antes.f)-Number(depois.f)],[1,1]);
});

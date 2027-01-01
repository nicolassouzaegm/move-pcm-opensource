import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

let db,cliente;
before(async()=>{db=await montarBanco();await semear(db,[]);cliente=(await db.query("insert into public.clients(name) values('Cliente fictício avaliação') returning id")).rows[0].id});
after(()=>db.close());
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const link=(uid,l,papel)=>como(uid,'select public.pcm_set_review_link($1)',[l],papel);
const pedir=(uid,novo=false,papel)=>como(uid,'select public.pcm_record_review_request($1,$2)',[cliente,novo],papel);
const total=async()=>(await db.query('select count(*)::int n from public.review_requests where client_id=$1',[cliente])).rows[0].n;

test('link só com https; pedido não duplica no dia e repetir exige confirmação',async()=>{
 await assert.rejects(link(u.gestor,'javascript:alert(1)'),/https/);
 await link(u.gestor,'https://exemplo.invalid/avaliar');await link(u.gestor,'https://exemplo.invalid/avaliar2');
 await pedir(u.gestor);await pedir(u.gestor);await pedir(u.gestor,true);assert.equal(await total(),1);
});
test('só o gestor',async()=>{
 for(const uid of [u.tecnico,u.inativo]){
  await assert.rejects(pedir(uid),/Acesso restrito/);await assert.rejects(link(uid,'https://exemplo.invalid/x'),/Acesso restrito/);
  assert.equal((await como(uid,'select count(*)::int n from public.review_requests'))[0].n,0);
 }
 await assert.rejects(pedir('',false,'anon'),/permission denied/);
 await assert.rejects(como(u.gestor,"insert into public.review_settings(link,updated_by) values('https://x.invalid',$1)",[u.gestor]),/permission denied/);
});
test('o retorno remove o que a migração criou',async()=>{
 await db.exec(await readFile(new URL('../docs/sql/054-avaliacao-google-retorno.sql',import.meta.url),'utf8'));
 assert.equal((await db.query("select count(*)::int n from pg_tables where tablename like 'review%'")).rows[0].n,0);
});

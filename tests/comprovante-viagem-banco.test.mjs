import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

let db,viagem,caminho;
before(async()=>{
 db=await montarBanco();await semear(db,['trip_records','trip_files']);
 viagem=Number((await db.query("insert into public.trip_records(happened_on,title,total_cents,content,created_by) values('2026-01-10','Viagem fictícia',100,'{}',$1) returning id",[u.gestor])).rows[0].id);
 caminho=viagem+'/22222222-2222-4222-8222-222222222222.pdf';
});
after(()=>db.close());
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const enviar=(uid,nome)=>como(uid,"insert into storage.objects(bucket_id,name) values('pcm-trips',$1)",[nome]);
const vejo=async uid=>[(await como(uid,"select count(*)::int n from storage.objects where bucket_id='pcm-trips'"))[0].n,(await como(uid,'select count(*)::int n from public.trip_files'))[0].n];
const anexar=(uid,papel)=>como(uid,'select public.pcm_add_trip_file($1,$2)',[viagem,caminho],papel);

test('só o gestor envia, vincula e lê',async()=>{
 await assert.rejects(enviar(u.tecnico,caminho),/row-level security/);
 await assert.rejects(enviar(u.gestor,viagem+'/x.exe'),/row-level security/);
 await assert.rejects(anexar(u.gestor),/não foi recebido/);
 await enviar(u.gestor,caminho);
 await assert.rejects(anexar(u.tecnico),/Acesso restrito/);
 await assert.rejects(anexar('','anon'),/permission denied/);
 await anexar(u.gestor);
 assert.deepEqual(await vejo(u.gestor),[1,1]);
 for(const uid of [u.tecnico,u.outro,u.inativo])assert.deepEqual(await vejo(uid),[0,0]);
 await assert.rejects(como(u.gestor,'delete from public.trip_files'),/permission denied/);
 await assert.rejects(db.query("update public.trip_files set path='x'"),/não pode ser alterado/);
});
test('viagem anulada não recebe comprovante',async()=>{
 await como(u.gestor,'select public.pcm_void_trip($1)',[viagem]);
 const outro=viagem+'/33333333-3333-4333-8333-333333333333.jpg';await enviar(u.gestor,outro);
 await assert.rejects(como(u.gestor,'select public.pcm_add_trip_file($1,$2)',[viagem,outro]),/anulada/);
});
test('o retorno remove o que a migração criou',async()=>{
 await db.exec(await readFile(new URL('../docs/sql/056-comprovantes-viagem-retorno.sql',import.meta.url),'utf8'));
 assert.equal((await db.query("select count(*)::int n from pg_policies where policyname like 'pcm_trips%'")).rows[0].n,0);
});

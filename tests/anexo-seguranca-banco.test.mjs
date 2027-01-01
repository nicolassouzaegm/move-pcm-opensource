import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

let db,registro,caminho;
before(async()=>{
 db=await montarBanco();await semear(db,[]);
 registro=Number((await db.query("insert into public.safety_records(profile_id,kind,title,issued_on,created_by) values($1,'aso','ASO fictício','2026-01-05',$2) returning id",[u.tecnico,u.gestor])).rows[0].id);
 caminho=registro+'/22222222-2222-4222-8222-222222222222.pdf';
});
after(()=>db.close());
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const enviar=(uid,nome)=>como(uid,"insert into storage.objects(bucket_id,name) values('pcm-safety',$1)",[nome]);
const vejo=async uid=>[(await como(uid,"select count(*)::int n from storage.objects where bucket_id='pcm-safety'"))[0].n,(await como(uid,'select count(*)::int n from public.safety_files where record_id=$1',[registro]))[0].n];
const anexar=(uid,r=registro,p=caminho)=>como(uid,'select public.pcm_add_safety_file($1,$2)',[r,p]);

test('só o gestor anexa; a própria pessoa lê o dela e mais ninguém',async()=>{
 await assert.rejects(enviar(u.tecnico,caminho),/row-level security/);
 await assert.rejects(enviar(u.gestor,registro+'/x.exe'),/row-level security/);
 await assert.rejects(anexar(u.gestor),/não foi recebido/);
 await enviar(u.gestor,caminho);
 await assert.rejects(anexar(u.tecnico),/Acesso restrito/);
 await anexar(u.gestor);
 assert.deepEqual(await vejo(u.gestor),[1,1]);assert.deepEqual(await vejo(u.tecnico),[1,1]);
 assert.deepEqual(await vejo(u.outro),[0,0]);assert.deepEqual(await vejo(u.inativo),[0,0]);
 await assert.rejects(como(u.gestor,'delete from public.safety_files'),/permission denied/);
 await assert.rejects(db.query("update public.safety_files set path='x'"),/não pode ser alterado/);
});
test('o retorno remove o que a migração criou',async()=>{
 await db.exec(await readFile(new URL('../docs/sql/053-anexo-seguranca-retorno.sql',import.meta.url),'utf8'));
 assert.equal((await db.query("select count(*)::int n from pg_policies where policyname like 'pcm_safety%'")).rows[0].n,0);
});

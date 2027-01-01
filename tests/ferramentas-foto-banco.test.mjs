import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

let db;
const F='11111111-1111-4111-8111-111111111111',foto=F+'/22222222-2222-4222-8222-222222222222.jpg';
before(async()=>{db=await montarBanco();await semear(db,[]);await db.query("insert into public.tools(id,code,name,holder_id) values($1,'FER-900','Fictícia',$2)",[F,u.tecnico])});
after(()=>db.close());
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const enviar=(uid,nome)=>como(uid,"insert into storage.objects(bucket_id,name) values('pcm-tools',$1)",[nome]);
const vejo=uid=>como(uid,"select count(*)::int n from storage.objects where bucket_id='pcm-tools'").then(r=>r[0].n);
const vincular=(uid,p=foto,tool=F)=>como(uid,'select public.pcm_set_tool_photo($1,$2)',[tool,p]);

test('só o gestor envia e vincula; quem está com a ferramenta vê a foto atual',async()=>{
 await assert.rejects(enviar(u.tecnico,foto),/row-level security/);
 await assert.rejects(enviar(u.gestor,'solta.jpg'),/row-level security/);
 await assert.rejects(vincular(u.gestor),/não foi recebida/);
 await enviar(u.gestor,foto);
 assert.equal(await vejo(u.tecnico),0,'antes de vincular');
 await assert.rejects(vincular(u.tecnico),/Acesso restrito/);
 await vincular(u.gestor);
 assert.equal(await vejo(u.tecnico),1);assert.equal(await vejo(u.gestor),1);assert.equal(await vejo(u.inativo),0);
 await db.query('update public.tools set holder_id=null where id=$1',[F]);
 assert.equal(await vejo(u.tecnico),0,'devolveu, não vê mais');
});
test('o retorno remove o que a migração criou',async()=>{
 await db.exec(await readFile(new URL('../docs/sql/049-foto-ferramenta-retorno.sql',import.meta.url),'utf8'));
 assert.equal((await db.query("select count(*)::int n from pg_policies where policyname like 'pcm_tool_photo%'")).rows[0].n,0);
});

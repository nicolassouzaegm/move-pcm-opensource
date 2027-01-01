import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

let db,os,proposta;
before(async()=>{
 db=await montarBanco();await semear(db,['document_sends']);
 os=(await db.query('select id from public.visits limit 1')).rows[0].id;
 proposta=(await db.query('select id from public.move_proposals limit 1')).rows[0].id;
 await db.query('update public.visits set technician_id=$1 where id=$2',[u.tecnico,os]);
});
after(()=>db.close());
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const anotar=(uid,tipo,id,papel)=>como(uid,'select public.pcm_log_document_send($1,$2)',[tipo,id],papel);
const ler=(uid,tipo,id,papel)=>como(uid,'select * from public.pcm_document_sends($1,$2)',[tipo,id],papel);

test('OS: gestão e o técnico do atendimento; proposta: só Vendas',async()=>{
 await anotar(u.gestor,'os',os);await anotar(u.tecnico,'os',os);await anotar(u.gestor,'proposta',proposta);
 assert.equal((await ler(u.tecnico,'os',os)).length,2);
 assert.equal((await ler(u.gestor,'proposta',proposta)).length,1);
 for(const [uid,tipo,id] of [[u.outro,'os',os],[u.inativo,'os',os],[u.tecnico,'proposta',proposta]]){
  await assert.rejects(anotar(uid,tipo,id),/restrito/);await assert.rejects(ler(uid,tipo,id),/restrito/);
 }
 await assert.rejects(anotar(u.gestor,'laudo',os),/desconhecido/);
 await assert.rejects(anotar('','os',os,'anon'),/permission denied/);
 // 059: só a gestão lê a tabela (para a cópia dos dados); ninguém grava direto.
 assert.equal((await como(u.gestor,'select * from public.document_sends')).length,3);
 for(const uid of [u.tecnico,u.inativo])assert.equal((await como(uid,'select * from public.document_sends')).length,0);
 await assert.rejects(como(u.gestor,'delete from public.document_sends'),/permission denied/);
});
test('o retorno remove o que a migração criou',async()=>{
 await db.exec(await readFile(new URL('../docs/sql/058-envio-documentos-retorno.sql',import.meta.url),'utf8'));
 assert.equal((await db.query("select count(*)::int n from pg_proc where proname like '%document_send%'")).rows[0].n,0);
});

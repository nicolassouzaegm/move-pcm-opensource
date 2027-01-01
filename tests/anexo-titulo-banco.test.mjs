import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

let db,titulo,caminho;
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
before(async()=>{
 db=await montarBanco();await semear(db,['fin_titulos','fin_baixas','fin_anexos']);
 const cliente=(await db.query('select id from public.clients limit 1')).rows[0].id;
 titulo=Number((await como(u.gestor,'select public.fin_titulo_guardar(null,null,$1) id',[{tipo:'receber',cliente_id:cliente,descricao:'Título fictício',valor_centavos:100,vencimento:'2026-12-10'}]))[0].id);
 caminho=titulo+'/22222222-2222-4222-8222-222222222222.pdf';
});
after(()=>db.close());
const enviar=(uid,nome)=>como(uid,"insert into storage.objects(bucket_id,name) values('pcm-finance',$1)",[nome]);
const vejo=async uid=>[(await como(uid,"select count(*)::int n from storage.objects where bucket_id='pcm-finance'"))[0].n,(await como(uid,'select count(*)::int n from public.fin_anexos'))[0].n];
const anexar=(uid,t=titulo,p=caminho)=>como(uid,'select public.fin_anexar($1,$2)',[t,p]);

test('só o gestor ativo envia, anexa e lê; nada se apaga',async()=>{
 await assert.rejects(enviar(u.tecnico,caminho),/row-level security/);
 await assert.rejects(enviar(u.gestor,titulo+'/x.exe'),/row-level security/);
 await assert.rejects(anexar(u.gestor),/não foi recebido/);
 await enviar(u.gestor,caminho);
 await assert.rejects(anexar(u.tecnico),/acesso|restrito/i);
 await assert.rejects(anexar(u.gestor,titulo+1),/não foi recebido/);
 await anexar(u.gestor);
 assert.deepEqual(await vejo(u.gestor),[1,1]);
 for(const uid of [u.tecnico,u.outro,u.inativo])assert.deepEqual(await vejo(uid),[0,0]);
 await assert.rejects(como(u.gestor,'delete from public.fin_anexos'),/permission denied/);
 await assert.rejects(db.query('delete from public.fin_anexos'));
 await assert.rejects(db.query("update public.fin_anexos set path='x'"));
 assert.equal((await db.query("select count(*)::int n from public.fin_eventos where acao='titulo_anexar'")).rows[0].n,1);
});
test('título cancelado não recebe anexo',async()=>{
 const outro=caminho.replace('2222.pdf','3333.pdf');
 await enviar(u.gestor,outro);
 await como(u.gestor,'select public.fin_titulo_cancelar($1,1,$2)',[titulo,'lançado errado']);
 await assert.rejects(anexar(u.gestor,titulo,outro),/cancelado/);
});
test('o retorno remove o que a migração criou',async()=>{
 await db.exec(await readFile(new URL('../docs/sql/062-anexo-titulo-retorno.sql',import.meta.url),'utf8'));
 assert.equal((await db.query("select count(*)::int n from pg_policies where policyname like 'pcm_finance%'")).rows[0].n,0);
 assert.equal((await db.query("select to_regclass('public.fin_anexos') r")).rows[0].r,null);
});

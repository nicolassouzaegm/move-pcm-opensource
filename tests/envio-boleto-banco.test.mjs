import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

let db,boleto;
before(async()=>{db=await montarBanco();await semear(db,[]);boleto=(await db.query('select id from public.fin_boletos limit 1')).rows[0].id});
after(()=>db.close());
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const anotar=(uid,tipo='lembrete',id=boleto,papel)=>como(uid,'select public.fin_boleto_anotar_envio($1,$2)',[id,tipo],papel);
const quantos=async()=>(await db.query("select count(*)::int n from public.fin_eventos where acao='boleto_envio'")).rows[0].n;

test('só o gestor anota; visitante e técnico não',async()=>{
 await anotar(u.gestor);await anotar(u.gestor,'pdf');
 assert.equal(await quantos(),2);
 await assert.rejects(anotar(u.gestor,'outro'),/desconhecida/);
 await assert.rejects(anotar(u.gestor,'pdf','99999999-9999-4999-8999-999999999999'),/não encontrado/);
 for(const uid of [u.tecnico,u.inativo])await assert.rejects(anotar(uid),/restrit|permission/i);
 await assert.rejects(anotar('','pdf',boleto,'anon'),/permission denied/);
 assert.equal(await quantos(),2);
});
test('o retorno remove o que a migração criou',async()=>{
 await db.exec(await readFile(new URL('../docs/sql/057-envio-boleto-retorno.sql',import.meta.url),'utf8'));
 assert.equal((await db.query("select count(*)::int n from pg_proc where proname='fin_boleto_anotar_envio'")).rows[0].n,0);
});

import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';

let db;
before(async()=>{db=await montarBanco();await db.exec('insert into public.vendas_ajustes default values')});
after(()=>db.close());
const gravar=v=>db.query('update public.vendas_ajustes set retorno_dias=$1',[v]);

test('nasce com 3, 7 e 15 e só aceita três prazos crescentes',async()=>{
 assert.deepEqual((await db.query('select retorno_dias d from public.vendas_ajustes')).rows[0].d,[3,7,15]);
 await gravar([2,10,30]);
 for(const ruim of [[3,7],[7,3,15],[3,3,15],[0,7,15],[3,7,366],[3,null,15]])await assert.rejects(gravar(ruim),/retorno_dias_check/,String(ruim));
});
test('o retorno remove a coluna',async()=>{
 await db.exec(await readFile(new URL('../docs/sql/048-prazos-retorno-retorno.sql',import.meta.url),'utf8'));
 assert.equal((await db.query("select count(*)::int n from information_schema.columns where table_name='vendas_ajustes' and column_name='retorno_dias'")).rows[0].n,0);
});

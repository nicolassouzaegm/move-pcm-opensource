import test from 'node:test';
import assert from 'node:assert/strict';
import {zipSync,unzipSync,strToU8} from 'fflate';
import {conferirCopia,lerTabela,montarCopia,TABELAS} from '../src/domain/copia.mjs';

const linhas=Array.from({length:25},(_,i)=>({id:i}));
const fonte={
 pagina:async(tabela,ordem,colunas,de)=>{if(tabela==='negada')throw Error('permission denied');return {linhas:linhas.slice(de,de+10),total:linhas.length}},
 listar:async()=>['pasta/foto.jpg','pasta/sumiu.jpg'],
 baixar:async(b,c)=>{if(c.endsWith('sumiu.jpg'))throw Error('não encontrado');return new Uint8Array([1,2,3])},
};
const opcoes={versao:'abc',geradoEm:'2026-12-26T12:00:00.000Z'};

test('pagina até o total mesmo com página menor que o pedido',async()=>{
 const r=await lerTabela(de=>fonte.pagina('x','id','*',de));
 assert.deepEqual(r.linhas,linhas);
});
test('cópia registra falhas em vez de omitir e confere ao reabrir',async()=>{
 const {zip,manifesto}=await montarCopia(fonte,opcoes,[['clients','id'],['negada','id']],['b']);
 assert.equal(manifesto.falhas.length,2);
 const r=await conferirCopia(zip);
 assert.deepEqual([r.tabelas,r.linhas,r.arquivos,r.problemas],[1,25,1,[]]);
});
test('total divergente aparece como falha',async()=>{
 const curta={...fonte,pagina:async(t,o,c,de)=>({linhas:de?[]:[{id:1}],total:3})};
 const {manifesto}=await montarCopia(curta,opcoes,[['clients','id']],[]);
 assert.match(manifesto.falhas[0],/1 de 3/);
});
test('arquivo alterado ou retirado é apontado',async()=>{
 const {zip}=await montarCopia(fonte,opcoes,[['clients','id']],['b']);
 const dentro=unzipSync(zip);
 dentro['tabelas/clients.json']=strToU8('[]');delete dentro['arquivos/b/pasta/foto.jpg'];
 const r=await conferirCopia(zipSync(dentro));
 assert.equal(r.problemas.length,2);
 await assert.rejects(conferirCopia(new Uint8Array([1,2,3])),/não é uma cópia/);
});
test('lista de tabelas sem repetição',()=>assert.equal(new Set(TABELAS.map(t=>t[0])).size,TABELAS.length));
// Ficam de fora de propósito: registros de remoção do Auvo, chaves de clique repetido do EPI e páginas do radar de licitações.
test('toda tabela da estrutura está na cópia, menos as internas',async()=>{
 const {readFileSync}=await import('node:fs');
 const sql=readFileSync(new URL('../docs/sql/esquema-tabelas.sql',import.meta.url),'utf8');
 const fora=[...sql.matchAll(/^create table public\.(\w+)/gm)].map(m=>m[1]).filter(t=>!TABELAS.some(x=>x[0]===t));
 assert.deepEqual(fora.sort(),['auvo_removals','pcm_epi_operations','vendas_paginas']);
});

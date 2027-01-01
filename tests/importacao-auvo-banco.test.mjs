import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

let db,cliente;
const item=(chave,d={})=>({chave,tipo:chave.split(':')[0],auvo_cliente:chave.startsWith('receber')?'900':'',fornecedor_nome:'Fornecedor fictício',fornecedor_documento:'',descricao:'Lançamento '+chave,categoria_auvo:'',valor_centavos:10000,emissao:'2026-11-05',competencia:'2026-11-05',vencimento:'2026-12-01',forma:'boleto',observacao:'',quitado:false,pago_centavos:0,data_pagamento:null,dado:{id:chave,v:1},detalhe:{},...d});
const pago=(chave,d={})=>item(chave,{quitado:true,pago_centavos:10000,data_pagamento:'2026-12-02',...d});
const importar=async(itens,simular=false,quem=u.gestor)=>{
 await db.exec('set role service_role');
 try{return (await db.query('select public.fin_srv_importar_auvo($1::jsonb,$2,$3) r',[JSON.stringify(itens),quem,simular])).rows[0].r}finally{await db.exec('reset role')}
};
const conta=async t=>Number((await db.query('select count(*) n from public.'+t)).rows[0].n);
before(async()=>{
 db=await montarBanco();await semear(db,['fin_titulos','fin_baixas','fin_fornecedores','fin_movimentacoes','fin_envios','fin_auvo_titulos','fin_auvo_importacoes']);
 cliente=(await db.query("update public.clients set auvo_id='900' where id=(select id from public.clients limit 1) returning id")).rows[0].id;
});
after(()=>db.close());

test('simulação não grava; importação grava uma vez e repetir não duplica',async()=>{
 const itens=[item('receber:1'),pago('receber:2'),pago('pagar:3',{pago_centavos:10250}),item('receber:4',{auvo_cliente:'nao-existe'})];
 const s=await importar(itens,true);
 assert.deepEqual([s.encontrados,s.novos,s.divergencias.length],[4,3,1]);
 assert.equal(await conta('fin_titulos'),0);assert.equal(await conta('fin_fornecedores'),0);
 const r=await importar(itens);
 assert.deepEqual([r.novos,r.ja_existentes,r.fornecedores_criados],[3,0,1]);
 assert.equal(await conta('fin_titulos'),3);assert.equal(await conta('fin_baixas'),2);
 const de_novo=await importar(itens);
 assert.deepEqual([de_novo.novos,de_novo.ja_existentes,de_novo.atualizados],[0,3,0]);
 assert.equal(await conta('fin_titulos'),3);assert.equal(await conta('fin_baixas'),2);
 const juros=(await db.query("select b.juros_centavos j,b.abatido_centavos a from public.fin_baixas b join public.fin_titulos t on t.id=b.titulo_id where t.origem_chave='pagar:3'")).rows[0];
 assert.deepEqual([Number(juros.j),Number(juros.a)],[250,10000]);
 assert.deepEqual(r.pcm['receber:pago'],r.auvo['receber:pago']);
});
test('pagamento no Auvo atualiza o título intocado; título mexido no PCM não é sobrescrito',async()=>{
 const r=await importar([pago('receber:1',{dado:{id:'receber:1',v:2}}),pago('receber:2'),pago('pagar:3',{pago_centavos:10250})]);
 assert.equal(r.atualizados,1);assert.equal(await conta('fin_baixas'),3);
 await db.exec("update public.fin_titulos set descricao='Ajustado no PCM',versao=versao+1 where origem_chave='receber:2'");
 const d=await importar([pago('receber:1',{dado:{id:'receber:1',v:2}}),pago('receber:2',{dado:{id:'receber:2',v:2},valor_centavos:20000}),pago('pagar:3',{pago_centavos:10250})]);
 assert.equal(d.divergencias.length,1);
 assert.equal((await db.query("select descricao from public.fin_titulos where origem_chave='receber:2'")).rows[0].descricao,'Ajustado no PCM');
});
test('lançamento manual igual não é duplicado, e o que sumiu do Auvo é apontado',async()=>{
 await db.query("insert into public.fin_titulos(tipo,cliente_id,descricao,valor_centavos,emissao,competencia,vencimento,criado_por) values('receber',$1,'Manual',555,'2026-12-01','2026-12-01','2026-12-20',$2)",[cliente,u.gestor]);
 const r=await importar([item('receber:9',{valor_centavos:555,vencimento:'2026-12-20'})]);
 assert.equal(r.novos,0);assert.ok(r.divergencias.some(x=>x.chave==='receber:9'&&/duplicidade/.test(x.motivo)));
 assert.equal(r.divergencias.filter(x=>/não veio mais/.test(x.motivo)).length,3);
});
test('despesa enviada pelo PCM fica ligada à saída do extrato',async()=>{
 const mov=(await db.query("insert into public.fin_movimentacoes(data,descricao,valor_centavos) values('2026-12-02','Pix fictício',-10000) returning id")).rows[0].id;
 await db.exec('set session_replication_role=replica');
 await db.query("insert into public.fin_envios(movimentacao_id,lote,estado,auvo_codigo,criado_por) values($1,gen_random_uuid(),'confirmado',77,$2)",[mov,u.gestor]);
 await db.exec('set session_replication_role=origin');
 await importar([pago('pagar:77')]);
 assert.equal((await db.query("select b.movimentacao_id m from public.fin_baixas b join public.fin_titulos t on t.id=b.titulo_id where t.origem_chave='pagar:77'")).rows[0].m,mov);
});
test('só o servidor chama, e só em nome de gestor ativo',async()=>{
 await assert.rejects(importar([],false,u.tecnico),/restrito/);
 await db.exec(`select set_config('teste.uid','${u.gestor}',false);set role authenticated`);
 await assert.rejects(db.query("select public.fin_srv_importar_auvo('[]',$1,true)",[u.gestor]),/permission denied/);
 await db.exec('reset role');
});

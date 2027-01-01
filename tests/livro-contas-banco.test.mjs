import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

let db,cliente,forn;
const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const fornecedor=(dados,id=null,uid=u.gestor)=>como(uid,'select public.fin_fornecedor_guardar($1,$2) id',[id,dados]).then(r=>r[0].id);
before(async()=>{
 db=await montarBanco();await semear(db,['fin_titulos','fin_baixas','fin_fornecedores','fin_movimentacoes']);
 cliente=(await db.query('select id from public.clients limit 1')).rows[0].id;
 forn=await fornecedor({nome:'Peças fictícias',documento:'11.222.333/0001-81'});
});
after(()=>db.close());
const base=(d={})=>({tipo:'receber',cliente_id:cliente,descricao:'Título fictício',valor_centavos:10000,emissao:'2026-11-20',vencimento:'2026-12-10',confirmar_repetido:true,...d});
const guardar=(d,id=null,versao=null,uid=u.gestor)=>como(uid,'select public.fin_titulo_guardar($1,$2,$3) id',[id,versao,base(d)]).then(r=>Number(r[0].id));
const ver=async id=>{const r=(await como(u.gestor,'select *,competencia::text comp from public.fin_titulos_situacao where id=$1',[id]))[0];return {...r,saldo:Number(r.saldo_centavos)}};
const baixar=async(itens,{data='2026-12-15',mov=null,uid=u.gestor}={})=>{
 const com=[];for(const i of itens)com.push({versao:i.versao??(await ver(i.titulo_id)).versao,...i});
 return (await como(uid,'select public.fin_baixar($1::jsonb,$2,$3) g',[JSON.stringify(com),data,mov]))[0].g;
};
const estornar=(ids,motivo='lançado errado',uid=u.gestor)=>como(uid,'select public.fin_baixa_estornar($1,$2)',[ids,motivo]);
const baixasDe=async id=>(await db.query('select id from public.fin_baixas where titulo_id=$1 and estornado_em is null order by id',[id])).rows.map(r=>Number(r.id));
const mov=async(valor,data='2026-12-15')=>(await db.query('insert into public.fin_movimentacoes(data,descricao,valor_centavos) values($1,$2,$3) returning id',[data,'Pix fictício',valor])).rows[0].id;

test('fornecedor: documento conferido como na tela, repetido é avisado',async()=>{
 const {documentoValido}=await import('../supabase/functions/financeiro/dominio/boleto.ts');
 for(const d of ['11222333000181','11222333000182','52998224725','52998224724','12ABC34501DE35','12ABC34501DE36','11111111111','00000000000000','123',''])
  assert.equal((await db.query('select fin_privado.documento_valido($1) v',[d])).rows[0].v,documentoValido(d),d);
 await assert.rejects(fornecedor({nome:'Outro',documento:'11222333000182'}),/não é válido/);
 await assert.rejects(fornecedor({nome:'Outro',documento:'11222333000181'}),/este CPF ou CNPJ/);
 await assert.rejects(fornecedor({nome:'peças FICTÍCIAS'}),/este nome/);
 const id=await fornecedor({nome:'Peças fictícias',confirmar_repetido:true});
 assert.equal(await fornecedor({nome:'Peças renomeadas',ativo:false},id),id);
});
test('situação calculada',async()=>{
 const hoje=(await db.query("select (now() at time zone 'America/Sao_Paulo')::date::text d")).rows[0].d;
 for(const [d,s] of [[{vencimento:'2020-01-01'},'vencido'],[{vencimento:hoje},'vence_hoje'],[{vencimento:'2999-01-01'},'em_aberto'],[{vencimento:'2020-01-01',previsto:true},'previsto']])
  assert.equal((await ver(await guardar(d))).situacao,s);
 const t=await ver(await guardar({}));
 assert.equal(t.comp,'2026-11-01','competência vem da emissão quando não informada');
});
test('parcial, juros, desconto, retenção e estorno fecham em centavos',async()=>{
 const id=await guardar({vencimento:'2020-01-01'});
 await baixar([{titulo_id:id,valor:4200,juros:150,multa:50}]);
 let t=await ver(id);assert.deepEqual([t.saldo,t.situacao,t.dias_atraso>0],[6000,'pago_em_parte',true]);
 await assert.rejects(baixar([{titulo_id:id,valor:6001}]),/passa do saldo/);
 await baixar([{titulo_id:id,valor:5400,desconto:100,retencao:500}]);
 t=await ver(id);assert.deepEqual([t.saldo,t.situacao,t.dias_atraso,Number(t.dinheiro_centavos)],[0,'pago',0,9600]);
 const [,segunda]=await baixasDe(id);
 await estornar([segunda]);
 assert.equal((await ver(id)).saldo,6000);
 await assert.rejects(estornar([segunda]),/mudou/);
 await assert.rejects(estornar(await baixasDe(id),' '),/motivo/);
 const s=(await db.query('select sum(t.valor_centavos)::bigint v,sum(s.saldo_centavos)::bigint sa,sum(s.abatido_centavos)::bigint a from public.fin_titulos t join public.fin_titulos_situacao s using(id) where t.cancelado_em is null')).rows[0];
 assert.equal(Number(s.v),Number(s.sa)+Number(s.a));
});
test('um Pix paga três títulos; passar do valor do extrato desfaz tudo',async()=>{
 const ids=[];for(const v of [1000,2000,3000])ids.push(await guardar({valor_centavos:v}));
 const curto=await mov(5999);
 await assert.rejects(baixar(ids.map((titulo_id,i)=>({titulo_id,valor:(i+1)*1000})),{mov:curto}),/passam do valor/);
 assert.equal((await baixasDe(ids[0])).length,0);
 const certo=await mov(6000);
 await baixar(ids.map((titulo_id,i)=>({titulo_id,valor:(i+1)*1000})),{mov:certo});
 for(const id of ids)assert.equal((await ver(id)).situacao,'pago');
 const outro=await guardar({valor_centavos:1});
 await assert.rejects(baixar([{titulo_id:outro,valor:1}],{mov:certo}),/passam do valor/,'a mesma entrada não conta duas vezes');
 await assert.rejects(baixar([{titulo_id:outro,valor:1}],{mov:certo,data:'2026-12-14'}),/a do extrato/);
 await assert.rejects(baixar([{titulo_id:outro,valor:1}],{mov:await mov(-100)}),/Entrada baixa/);
});
test('toque duplo, versão antiga e título repetido no pedido não baixam duas vezes',async()=>{
 const id=await guardar({}),{versao}=await ver(id);
 await assert.rejects(baixar([{titulo_id:id,valor:10},{titulo_id:id,valor:10}]),/mudou/);
 await baixar([{titulo_id:id,valor:10,versao}]);
 await assert.rejects(baixar([{titulo_id:id,valor:10,versao}]),/mudou/);
 await assert.rejects(baixar([{titulo_id:id,valor:10}],{data:'2999-01-01'}),/até hoje/);
 for(const ruim of [{valor:-1},{valor:0},{valor:10,juros:11},{valor:10,desconto:-1}])await assert.rejects(baixar([{titulo_id:id,...ruim}]),/Confira os valores|Informe o valor/);
 await assert.rejects(guardar({confirmar_repetido:false}),/título igual/);
});
test('alterar e cancelar respeitam a baixa e a versão',async()=>{
 const id=await guardar({previsto:true});
 await baixar([{titulo_id:id,valor:5000}]);
 let t=await ver(id);assert.equal(t.previsto,false);
 await assert.rejects(guardar({valor_centavos:4999},id,t.versao),/já baixado/);
 await assert.rejects(guardar({cliente_id:null,fornecedor_id:forn},id,t.versao),/estorne antes/);
 await assert.rejects(guardar({},id,t.versao-1),/mudou/);
 await guardar({valor_centavos:5000},id,t.versao);
 t=await ver(id);assert.equal(t.situacao,'pago');
 const cancelar=(v,m='engano')=>como(u.gestor,'select public.fin_titulo_cancelar($1,$2,$3)',[id,v,m]);
 await assert.rejects(cancelar(t.versao),/estorne antes/);
 await estornar(await baixasDe(id));t=await ver(id);
 await assert.rejects(cancelar(t.versao,''),/motivo/);
 await cancelar(t.versao);t=await ver(id);
 assert.deepEqual([t.situacao,t.saldo],['cancelado',0]);
 await assert.rejects(baixar([{titulo_id:id,valor:1}]),/mudou/);
 await assert.rejects(guardar({},id,t.versao),/mudou/);
});
test('código de barras não repete e a origem não pode ser forjada',async()=>{
 const codigo_barras='7'.repeat(44),d={tipo:'pagar',cliente_id:null,fornecedor_id:forn,codigo_barras};
 const id=await guardar({...d,origem:'auvo',origem_chave:'9',versao:50,cancelado_em:'2026-01-01'}),t=await ver(id);
 assert.deepEqual([t.origem,t.origem_chave,t.versao,t.cancelado_em,t.pessoa],['manual','',1,null,'Peças fictícias']);
 await assert.rejects(guardar(d),/código de barras/);
 await assert.rejects(guardar({fornecedor_id:forn}),/um cliente ou um fornecedor/);
 await assert.rejects(guardar({custo_cliente_id:cliente,custo_equipamento_id:cliente}),/um centro de custo/);
});
test('só gestor ativo lê e grava; ninguém grava direto nem apaga; tudo fica registrado',async()=>{
 const id=await guardar({}),{versao}=await ver(id);
 for(const uid of [u.tecnico,u.inativo]){
  for(const t of ['fin_titulos','fin_baixas','fin_fornecedores','fin_titulos_situacao'])assert.equal((await como(uid,'select count(*)::int n from public.'+t))[0].n,0,t);
  await assert.rejects(guardar({},null,null,uid),/Acesso restrito/);
  await assert.rejects(baixar([{titulo_id:id,valor:1,versao}],{uid}),/Acesso restrito/);
  await assert.rejects(estornar([1],'motivo',uid),/Acesso restrito/);
  await assert.rejects(fornecedor({nome:'x'},null,uid),/Acesso restrito/);
  await assert.rejects(como(uid,'select public.fin_titulo_cancelar($1,$2,$3)',[id,versao,'motivo']),/Acesso restrito/);
 }
 await assert.rejects(como('','select * from public.fin_titulos_situacao',[],'anon'),/permission denied/);
 await assert.rejects(como('','select public.fin_baixar(null,null)',[],'anon'),/permission denied/);
 await assert.rejects(como(u.gestor,'update public.fin_titulos set valor_centavos=1'),/permission denied/);
 await assert.rejects(como(u.gestor,"update public.fin_titulos_situacao set descricao='x'"),/permission denied|cannot update view/);
 await assert.rejects(db.query('delete from public.fin_titulos'),/não pode ser alterado nem apagado/);
 const acoes=(await db.query("select distinct acao from public.fin_eventos where quem=$1",[u.gestor])).rows.map(r=>r.acao);
 for(const a of ['fornecedor_guardar','titulo_criar','titulo_alterar','titulo_cancelar','titulo_baixar','baixa_estornar'])assert.ok(acoes.includes(a),a);
});
test('o retorno remove só o que a migração criou, e ela pode ser reaplicada',async()=>{
 const ler=f=>readFile(new URL('../docs/sql/'+f,import.meta.url),'utf8');
 const foto=async()=>(await db.query("select (select count(*) from pg_class where relnamespace='public'::regnamespace)::int c,(select count(*) from pg_proc where pronamespace in ('public'::regnamespace,'fin_privado'::regnamespace))::int f")).rows[0];
 const antes=await foto();
 // A 062 e a 072 dependem dos títulos: são desfeitas primeiro e refeitas depois.
 await db.exec(await ler('072-importacao-auvo-retorno.sql'));
 await db.exec(await ler('062-anexo-titulo-retorno.sql'));
 await db.exec(await ler('061-livro-de-contas-retorno.sql'));
 assert.equal((await db.query("select count(*)::int n from pg_class where relname ~ '^fin_(titulos|baixas|fornecedores)'")).rows[0].n,0);
 await db.exec(await ler('061-livro-de-contas.sql'));
 await db.exec(await ler('062-anexo-titulo.sql'));
 await db.exec(await ler('072-importacao-auvo.sql'));
 assert.deepEqual(await foto(),antes);
});

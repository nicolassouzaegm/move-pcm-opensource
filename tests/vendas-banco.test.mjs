import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const gestor='00000000-0000-4000-8000-000000000001',tecnico='00000000-0000-4000-8000-000000000002';
/** Postgres de verdade, em memória, com o mínimo do Supabase que o módulo usa (inclusive as permissões automáticas dele). */
async function preparar(){
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
  alter default privileges in schema public grant all on tables to anon,authenticated,service_role;alter default privileges in schema public grant all on functions to anon,authenticated,service_role;
  create schema auth;grant usage on schema auth to authenticated;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('teste.uid',true),'')::uuid$$;
  create table public.profiles(id uuid primary key,role text,active boolean);insert into public.profiles values('${gestor}','admin',true),('${tecnico}','technician',true);
  create schema extensions;create function extensions.gen_random_bytes(int) returns bytea language sql as $$select '\\x0102'::bytea$$;
  create schema vault;create table vault.secrets(name text,decrypted_secret text);create view vault.decrypted_secrets as select * from vault.secrets;create function vault.create_secret(s text,n text) returns void language sql as $$insert into vault.secrets values(n,s)$$;
  create schema net;create table net.chamadas(url text,headers jsonb);create function net.http_post(url text,body jsonb,headers jsonb,timeout_milliseconds int) returns bigint language sql as $$insert into net.chamadas values(url,headers);select 1::bigint$$;
  create schema cron;create function cron.schedule(a text,b text,c text) returns bigint language sql as $$select 1::bigint$$;`);
 await db.exec(await readFile(new URL('../docs/sql/vendas.sql',import.meta.url),'utf8'));
 const como=async(papel,uid='')=>{await db.exec(`reset role;select set_config('teste.uid','${uid}',false);${papel?'set role '+papel:''}`)};
 const um=async(sql,p=[])=>Object.values((await db.query(sql,p)).rows[0]??{})[0];
 const item=(id,x={})=>({id,objeto:'Elevador',orgao:'Prefeitura',municipio:'Ipatinga',ibge:'3131307',modalidade:'Pregão',valor:1000,encerra:'2099-01-01T08:00:00-03:00',link:'https://pncp.gov.br/x',servicos:['Elevadores'],aberta:true,...x});
 const salvar=(busca,m,p,total,itens,uf='MG')=>db.query('select vendas_srv_salvar($1,$2,$3,$4,$5,$6,$7)',[busca,uf,m,p,total,itens.length,JSON.stringify(itens)]);
 return {db,como,um,item,salvar};
}
test('técnico, visitante e gestor inativo não veem nem gravam; gestor não usa funções do servidor',async()=>{
 const {db,como,um,item,salvar}=await preparar();
 const busca=await um('select vendas_privado.iniciar_busca()');await db.query('select * from vendas_srv_reservar(20)');await salvar(busca,4,1,1,[item('a')]);
 await como('authenticated',tecnico);
 assert.equal(await um('select vendas_tenho_acesso()'),false);
 for(const t of ['licitacoes','negocios','ajustes','buscas'])assert.equal(await um(`select count(*)::int from vendas_${t}`),0);
 await assert.rejects(um(`insert into vendas_negocios(cliente,servico) values('x','y')`),/row-level security/);
 await assert.rejects(um(`select vendas_ter_interesse('a')`),/Acesso restrito/);await assert.rejects(um('select vendas_buscar_agora()'),/Acesso restrito/);
 await como('anon');await assert.rejects(um('select count(*) from vendas_licitacoes'),/permission denied/);await assert.rejects(um('select vendas_tenho_acesso()'),/permission denied/);
 await como('authenticated',gestor);
 assert.equal(await um('select vendas_tenho_acesso()'),true);assert.equal(await um('select count(*)::int from vendas_licitacoes'),1);
 for(const sql of [`select vendas_srv_segredo_ok('x')`,'select vendas_srv_reservar(1)',`select vendas_srv_salvar(1,'MG',1,1,1,1,'[]')`,`select vendas_srv_falhou(1,'MG',1,1)`,'select vendas_privado.iniciar_busca()','select vendas_privado.tique()',`update vendas_licitacoes set link='https://pncp.gov.br/y'`,'select count(*) from vendas_paginas','delete from vendas_licitacoes'])await assert.rejects(um(sql),/permission denied/,sql);
 await como('');await db.exec('update profiles set active=false');await como('authenticated',gestor);assert.equal(await um('select count(*)::int from vendas_licitacoes'),0);
});
test('interesse abre um negócio só; descartar e ajustar funcionam; fechar limpa o próximo contato',async()=>{
 const {db,como,um,item,salvar}=await preparar();
 const busca=await um('select vendas_privado.iniciar_busca()');await db.query('select * from vendas_srv_reservar(20)');await salvar(busca,4,1,1,[item('a'),item('b')]);
 await como('authenticated',gestor);
 const id=await um(`select vendas_ter_interesse('a')`);assert.equal(await um(`select vendas_ter_interesse('a')`),id);
 assert.equal(await um('select count(*)::int from vendas_negocios'),1);
 assert.equal(await um(`update vendas_licitacoes set situacao='descartada' where id='b' returning situacao`),'descartada');
 assert.equal(await um('update vendas_ajustes set raio_km=null returning unico'),true);
 await db.query(`update vendas_negocios set proximo_contato='2026-12-24' where id=$1`,[id]);
 const r=(await db.query(`update vendas_negocios set etapa='ganho' where id=$1 returning proximo_contato,fechado_em`,[id])).rows[0];
 assert.equal(r.proximo_contato,null);assert.ok(r.fechado_em);
 assert.equal(await um('delete from vendas_negocios returning etapa'),'ganho');
});
test('radar: fila, páginas novas, repetição sem duplicar, decisão preservada e falha contada',async()=>{
 const {db,como,um,item,salvar}=await preparar();
 const busca=await um('select vendas_privado.iniciar_busca()');assert.equal(await um('select vendas_privado.iniciar_busca()'),busca);
 await db.exec('select vendas_privado.tique()');assert.equal(await um(`select headers->>'x-vendas-cron' from net.chamadas`),'0102');
 await como('service_role');assert.equal(await um(`select vendas_srv_segredo_ok('0102')`),true);assert.equal(await um(`select vendas_srv_segredo_ok('')`),false);
 for(const n of [6,2,0])assert.equal((await db.query('select * from vendas_srv_reservar(20)')).rows.length,n);
 await como('');await db.exec('select vendas_privado.tique()');assert.equal(await um('select count(*)::int from net.chamadas'),1,'não chama de novo com leitura em curso');
 await salvar(busca,4,1,3,[item('a'),item('a'),item('fechada',{aberta:false})]);await salvar(busca,4,1,3,[item('atrasada')]);
 assert.equal(await um('select novas from vendas_buscas'),1);
 await db.exec(`update vendas_licitacoes set situacao='descartada'`);
 for(const m of [5,6,7,8,9])await salvar(busca,m,1,0,[]);await salvar(busca,0,1,1,[],'FIEMG');
 assert.equal((await db.query('select * from vendas_srv_reservar(20)')).rows.length,2);
 await salvar(busca,4,2,3,[item('a',{aberta:false,encerra:'2099-02-01T08:00:00-03:00'})]);
 assert.deepEqual((await db.query('select situacao,aberta from vendas_licitacoes')).rows,[{situacao:'descartada',aberta:false}]);
 await salvar(busca,4,3,3,[]);assert.equal(await um('select concluida_em from vendas_buscas'),null);
 for(let n=0;n<4;n++){await db.query('select vendas_srv_falhou($1,$2,12,1)',[busca,'MG']);await db.query('select * from vendas_srv_reservar(20)')}
 const b=(await db.query('select concluida_em,falhas,novas from vendas_buscas')).rows[0];assert.ok(b.concluida_em);assert.equal(b.falhas,1);assert.equal(b.novas,1);
 await como('authenticated',gestor);await assert.rejects(um('select vendas_buscar_agora()'),/agora há pouco/);
});
test('raio decide os estados; distância vem da cidade; quem some do portal ou do filtro sai da lista',async()=>{
 const {db,como,um,item,salvar}=await preparar();
 const ufs=async()=>(await db.query(`select distinct uf from vendas_paginas where uf<>'FIEMG' order by 1`)).rows.map(r=>r.uf);
 const lerTudo=async(busca,itens={})=>{for(let n=0;n<20;n++){const {rows}=await db.query('select * from vendas_srv_reservar(20)');for(const r of rows)await salvar(busca,r.modalidade,r.pagina,1,r.modalidade===4?itens[r.uf]??[]:[],r.uf)}};
 await db.exec(`insert into vendas_privado.municipios values('3131307','MG',90),('3205309','ES',237),('2927408','BA',751)`);
 const b1=await um('select vendas_privado.iniciar_busca()');assert.deepEqual(await ufs(),['ES','MG']);
 await lerTudo(b1,{MG:[item('mg'),item('some'),item('negocio')],ES:[item('es',{municipio:'Vitória',ibge:'3205309'})]});
 assert.deepEqual((await db.query(`select municipio,km from vendas_licitacoes where id in ('mg','es') order by id`)).rows,[{municipio:'Vitória/ES',km:237},{municipio:'Ipatinga',km:90}]);
 await como('authenticated',gestor);await um(`select vendas_ter_interesse('negocio')`);
 await um('update vendas_ajustes set raio_km=200 returning unico');await como('');assert.equal(await um('select count(*)::int from vendas_buscas'),1,'raio menor não busca de novo');
 await como('authenticated',gestor);await um('update vendas_ajustes set raio_km=800 returning unico');await como('');
 assert.deepEqual(await ufs(),['BA','ES','MG']);const b2=await um('select max(id)::int from vendas_buscas');assert.notEqual(b2,b1);
 await lerTudo(b2,{MG:[item('mg')],ES:[item('es')]});
 assert.ok(await um('select concluida_em from vendas_buscas where id=$1',[b2]));
 assert.deepEqual((await db.query('select id from vendas_licitacoes where aberta order by id')).rows.map(r=>r.id),['es','mg','negocio']);
 await db.exec('update vendas_ajustes set raio_km=null');await db.query('select vendas_privado.iniciar_busca()');assert.deepEqual(await ufs(),['MG']);
});
test('portal da Fiemg entra na mesma busca, com a cidade sem sufixo e só com link conhecido',async()=>{
 const {db,um,item,salvar}=await preparar();
 await db.exec(`insert into vendas_privado.municipios values('3131307','MG',90)`);
 const busca=await um('select vendas_privado.iniciar_busca()');await db.query('select * from vendas_srv_reservar(20)');await db.query('select * from vendas_srv_reservar(20)');
 await assert.rejects(salvar(busca,0,1,1,[item('ruim',{link:'https://outro.com/x'})],'FIEMG'),/check constraint/);
 await salvar(busca,0,1,1,[item('FIEMG-1',{link:'https://compras.fiemg.com.br/x'}),item('FIEMG-2',{link:'https://compras.fiemg.com.br/y',municipio:'',ibge:null})],'FIEMG');
 assert.deepEqual((await db.query('select id,municipio,km from vendas_licitacoes order by id')).rows,[{id:'FIEMG-1',municipio:'Ipatinga',km:90},{id:'FIEMG-2',municipio:'',km:null}]);
});

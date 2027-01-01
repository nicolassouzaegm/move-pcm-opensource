import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const gestor='00000000-0000-4000-8000-000000000001',tecnico='00000000-0000-4000-8000-000000000002',P='00000000-0000-4000-8000-0000000000a1';
/** Postgres em memória com o mínimo do Supabase e as permissões automáticas dele. */
async function preparar(){
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
  alter default privileges in schema public grant all on tables to anon,authenticated,service_role;alter default privileges in schema public grant all on functions to anon,authenticated,service_role;
  create schema auth;grant usage on schema auth to authenticated;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('teste.uid',true),'')::uuid$$;
  create table auth.users(id uuid primary key);insert into auth.users values('${gestor}'),('${tecnico}');
  create table public.profiles(id uuid primary key,name text,role text,active boolean);insert into public.profiles values('${gestor}','G','admin',true),('${tecnico}','T','technician',true);
  create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);
  alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant select,insert on storage.objects to authenticated;
  create schema cron;create function cron.schedule(a text,b text,c text) returns bigint language sql as $$select 1::bigint$$;
  create schema vendas_privado;grant usage on schema vendas_privado to authenticated;
  create function vendas_privado.autorizado() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;`);
 await db.exec(await readFile(new URL('../docs/sql/vendas-propostas.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../docs/sql/vendas-modelos.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../docs/sql/vendas-clientes-cpf.sql',import.meta.url),'utf8'));
 const como=async(papel,uid='')=>{await db.exec(`reset role;select set_config('teste.uid','${uid}',false);${papel?'set role '+papel:''}`)};
 const linha=async(sql,p=[])=>(await db.query(sql,p)).rows[0];
 const um=async(sql,p=[])=>Object.values(await linha(sql,p)??{})[0];
 // Sem milissegundos a menos: a hora vai e volta como texto, igual no navegador.
 const chamar=(nome,id,extra='')=>linha(`select id,number_seq,number_year,status,revision_no,revision_of,content from ${nome}('${id}',(select updated_at from move_proposals where id='${id}')${extra})`);
 return {db,como,linha,um,chamar};
}
const conteudo=(x={})=>({client:'Cliente',valid:30,approved:false,services:[{name:'S',desc:'d',qty:1,price:100,type:'avulso'}],review:{title:'Título',objective:'Obj',services:[{name:'S',desc:'d'}]},...x});
const criar=(um,id,c=conteudo())=>um(`insert into move_proposals(id,title,content,status) values($1,'t',$2,'em_revisao') returning id`,[id,JSON.stringify(c)]);

test('cliente aceita CNPJ, CPF ou nenhum documento',async()=>{
 const {como,um}=await preparar();await como('authenticated',gestor);const novo=doc=>um('insert into move_clients(legal_name,cnpj) values($1,$2) returning id',['X',doc]);
 for(const doc of [null,null,'52998224725','11222333000181'])await novo(doc);
 for(const doc of ['529982247','529.982.247-25','ABCDEFGHI12'])await assert.rejects(novo(doc),/move_clients_cnpj_check/);
 await assert.rejects(novo('52998224725'),/move_clients_cnpj_key/);
});

test('clientes do Auvo completam só o que está em branco',async()=>{
 const {db,como,um,linha}=await preparar();
 await db.exec(`create table public.clients(id uuid primary key default gen_random_uuid(),auvo_id text,name text,active boolean default true,synced_at timestamptz,tax_document text,address text,city text,state text,phone text,email text);
  insert into clients(auvo_id,name,tax_document,address,phone,email) values('1','Pessoa','529.982.247-25','Rua A, 10, São João Evangelista - MG, 39705-000, Brasil','(33) 1','novo@x.invalid'),('2','Empresa','11222333000181',null,null,null),('3','Repetido','11144477735',null,null,null),('PCM-TEST-1','Teste',null,null,null,null),('4','Novo',null,'35180-070, Timóteo, MG, Brasil',null,null);
  insert into move_clients(legal_name,source,external_id,email,address,extra) values('Pessoa','auvo','1','meu@x.invalid','{}','{}'),('Empresa','auvo','2','','{}','{"billing_address":{"uf":"MG","city":"Timóteo","street":"Rua B","number":"5"}}'),('Repetido','auvo','3','','{}','{"billing_address":{"city":"selecione"}}');
  insert into move_clients(legal_name,cnpj) values('Outro','11144477735');`);
 await db.exec(await readFile(new URL('../docs/sql/vendas-clientes-auvo.sql',import.meta.url),'utf8'));
 const ver=id=>linha('select cnpj,phone,email,address from move_clients where external_id=$1',[id]);
 assert.deepEqual(await ver('1'),{cnpj:'52998224725',phone:'(33) 1',email:'meu@x.invalid',address:{raw:'Rua A, 10, São João Evangelista - MG, 39705-000, Brasil',city:'São João Evangelista',uf:'MG'}});
 assert.deepEqual(await ver('2'),{cnpj:'11222333000181',phone:'',email:'',address:{raw:'Rua B, 5, Timóteo - MG',city:'Timóteo',uf:'MG'}});
 assert.deepEqual(await ver('3'),{cnpj:null,phone:'',email:'',address:{}},'documento de outro cadastro não é copiado');
 assert.equal((await ver('4')).address.raw,'35180-070, Timóteo, MG, Brasil');assert.equal(await ver('PCM-TEST-1'),undefined);
 // A leitura de hora em hora: completa o que apareceu, não troca o que existe e não mexe em quem não mudou.
 const antes=await um(`select updated_at::text from move_clients where external_id='2'`);
 await db.exec(`update clients set synced_at=now();update clients set phone='(33) 2',tax_document='11144477735' where auvo_id='1';insert into clients(auvo_id,name,tax_document) values('5','Outro novo','39053344705')`);
 assert.equal((await ver('1')).phone,'(33) 1');assert.equal((await ver('1')).cnpj,'52998224725');assert.equal((await ver('5')).cnpj,'39053344705');
 assert.equal(await um(`select updated_at::text from move_clients where external_id='2'`),antes);
 await como('authenticated',tecnico);await assert.rejects(um('select vendas_privado.clientes_completar(c) from clients c'),/permission denied/);
});

test('técnico e visitante não veem nem gravam propostas, anexos ou cópias',async()=>{
 const {como,um}=await preparar();
 await como('authenticated',gestor);await criar(um,P);await um(`insert into move_clients(legal_name) values('X') returning id`);await um('select move_backup_create()');
 await um(`insert into storage.objects(bucket_id,name) values('move-proposal-files','${P}/${P}.pdf') returning id`);
 await assert.rejects(um(`insert into storage.objects(bucket_id,name) values('move-proposal-files','solto.exe') returning id`),/row-level security/);
 await como('authenticated',tecnico);
 for(const t of ['move_equipment_models','move_clients','move_proposals','move_settings','storage.objects'])assert.equal(await um(`select count(*)::int from ${t}`),0,t);
 await assert.rejects(criar(um,gestor),/row-level security/);await assert.rejects(um(`insert into move_equipment_models(name) values('X') returning id`),/row-level security/);
 for(const f of [`move_finalize_proposal('${P}',now())`,`move_start_revision('${P}',now())`,`move_finish_revision('${P}',now())`,`move_set_commercial_status('${P}',now(),'aceita')`,'move_backup_create()','move_backup_list()',`move_backup_export('${P}')`])await assert.rejects(um('select '+f),/Acesso restrito/,f);
 await assert.rejects(um(`select vendas_privado.propostas_copiar('manual')`),/permission denied/);
 await como('anon');await assert.rejects(um('select count(*) from move_proposals'),/permission denied/);await assert.rejects(um('select move_backup_list()'),/permission denied/);
});
test('concluir numera em sequência uma vez só e trava a edição direta',async()=>{
 const {db,como,um,chamar}=await preparar();
 await db.exec('update move_settings set next_number=84');await como('authenticated',gestor);
 await criar(um,P);await assert.rejects(um(`select move_finalize_proposal('${P}','2000-01-01')`),/outro acesso/);
 const r=await chamar('move_finalize_proposal',P);assert.equal(r.number_seq,84);assert.equal(r.content.number,'#084/'+r.number_year);assert.equal(r.content.approved,true);
 assert.equal((await chamar('move_finalize_proposal',P)).number_seq,84);assert.equal(await um('select next_number from move_settings'),85);
 assert.equal(await um(`update move_proposals set title='x' where id='${P}' returning id`),undefined);assert.equal(await um(`delete from move_proposals where id='${P}' returning id`),undefined);
 await assert.rejects(um(`update move_proposals set number_seq=1 returning id`),/permission denied/);
 await assert.rejects(um(`insert into move_proposals(revision_no) values(3)`),/permission denied/);
});
test('proposta incompleta ou com valor inválido não é concluída',async()=>{
 const {como,um,chamar}=await preparar();await como('authenticated',gestor);
 const casos=[[{client:' '},/cliente/],[{review:null},/título/],[{valid:0},/Validade/],[{services:[]},/Quantidade/],[{services:[{qty:1,price:-1,type:'avulso'}]},/Valores/],[{services:[{qty:1,price:5,type:'cortesia'}]},/Cortesia/],[{paymentPlan:{mode:'entrada_entrega',entry:100}},/Entrada/],[{paymentPlan:{mode:'parcelado',installments:1}},/parcelas/]];
 for(const [x,erro] of casos){await criar(um,P,conteudo(x));await assert.rejects(chamar('move_finalize_proposal',P),erro);await um(`delete from move_proposals returning id`)}
});
test('revisão mantém o número, guarda o histórico e volta a situação',async()=>{
 const {como,um,chamar}=await preparar();await como('authenticated',gestor);await criar(um,P);await chamar('move_finalize_proposal',P);
 assert.equal((await chamar('move_set_commercial_status',P,`,'enviada'`)).status,'enviada');
 const d=await chamar('move_start_revision',P);assert.equal(d.revision_of,P);assert.equal(d.content.number,null);assert.equal((await chamar('move_start_revision',P)).id,d.id);
 await assert.rejects(chamar('move_finalize_proposal',d.id),/revisão/);
 await um(`update move_proposals set content=jsonb_set(content,'{review,title}','"Novo"') where id=$1 returning id`,[d.id]);
 const r=await chamar('move_finish_revision',d.id);assert.deepEqual([r.id,r.number_seq,r.revision_no,r.status,r.content.review.title],[P,80,1,'aprovada_internamente','Novo']);
 assert.equal((await chamar('move_finish_revision',d.id)).id,P,'repetir não falha');
 assert.equal(await um('select count(*)::int from move_revisions'),2);assert.equal(await um('select count(*)::int from move_proposals'),1);assert.equal(await um('select count(*)::int from move_status_events'),2);
});
test('exclusão em lote é tudo ou nada; cópias guardam só sete',async()=>{
 const {db,como,um}=await preparar();await como('authenticated',gestor);await criar(um,P);
 const item=await um(`select jsonb_build_object('id',id,'updated_at',updated_at) from move_proposals`);
 await assert.rejects(um('select move_delete_drafts($1)',[JSON.stringify([item,{...item,id:gestor}])]),/Nada foi excluído/);assert.equal(await um('select count(*)::int from move_proposals'),1);
 const id=await um('select move_backup_create()');const c=await um('select move_backup_export($1)',[id]);
 assert.equal(c.backup.tables.move_proposals.length,1);assert.equal(c.backup.counts.move_members,1);assert.equal(c.backup.counts.member_audit,0);await assert.rejects(um('select move_backup_create()'),/recente/);
 assert.equal(await um('select move_delete_drafts($1)',[JSON.stringify([item])]),1);
 await como('');for(let i=0;i<9;i++)await db.exec(`select vendas_privado.propostas_copiar('automatico')`);assert.equal(await um('select count(*)::int from vendas_privado.propostas_copias'),7);
});
test('modelos de equipamento: gestor cadastra sem repetir nome, e a cópia de segurança os inclui',async()=>{
 const {como,um}=await preparar();await como('authenticated',gestor);
 assert.equal(await um(`select specs->>'passageiros' from move_equipment_models where name='Acme MRL 450'`),'6');
 await assert.rejects(um(`insert into move_equipment_models(name) values(' acme mrl 450 ') returning id`),/move_models_active_name_idx/);
 await um(`update move_equipment_models set active=false where name='Acme MRL 450' returning id`);await um(`insert into move_equipment_models(name) values('Acme MRL 450') returning id`);
 await assert.rejects(um(`delete from move_equipment_models returning id`),/permission denied/);
 const total=await um('select count(*)::int from move_equipment_models'),c=await um('select move_backup_export($1)',[await um('select move_backup_create()')]);assert.equal(c.backup.counts.move_equipment_models,total);
});

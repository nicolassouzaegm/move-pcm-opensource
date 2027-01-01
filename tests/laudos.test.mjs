import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {laudoNoControle,laudoStatus,addMonths,noticeStage,noticeKey,pendingNotices,noticeMessage,whatsappNumber} from '../src/domain/laudos.mjs';
test('vencendo começa 30 dias antes e vencido no dia seguinte ao vencimento',()=>{assert.equal(laudoStatus('2027-01-21','2026-12-21'),'ok');assert.equal(laudoStatus('2027-01-21','2026-12-22'),'wait');assert.equal(laudoStatus('2027-01-01','2026-12-22'),'wait');assert.equal(laudoStatus('2026-12-22','2026-12-22'),'wait');assert.equal(laudoStatus('2026-12-21','2026-12-22'),'late');assert.equal(laudoStatus(null,'2026-12-22'),'late')});
test('renovação soma meses sem passar do fim do mês',()=>{assert.equal(addMonths('2026-12-22',6),'2027-06-22');assert.equal(addMonths('2026-08-31',6),'2027-02-28');assert.equal(addMonths('2026-05-05',12),'2027-05-05')});
test('aviso aos 60, 30 e 7 dias e depois de vencido',()=>{const t='2026-12-24';for(const [due,s] of [['2027-02-23',null],['2027-02-22','60'],['2027-01-24','60'],['2027-01-23','30'],['2027-01-01','30'],['2026-12-31','7'],['2026-12-24','7'],['2026-12-23','late'],[null,null]])assert.equal(noticeStage(due,t),s,String(due))});
test('aviso feito some só daquela etapa e daquele vencimento; dúvida não entra na mensagem',()=>{
 const l={id:'a',client_name:'X',service:'SPDA',due_on:'2027-01-20',review_note:null};const done=new Set([noticeKey('a','2027-01-20','60')]);
 assert.equal(pendingNotices([l],done,'2026-12-24').ready[0].stage,'30');done.add(noticeKey('a','2027-01-20','30'));assert.equal(pendingNotices([l],done,'2026-12-24').ready.length,0);
 assert.equal(pendingNotices([l],done,'2027-01-15').ready[0].stage,'7');assert.equal(pendingNotices([{...l,due_on:'2027-01-21'}],done,'2026-12-24').ready.length,1);
 const q=pendingNotices([{...l,review_note:'conferir'}],new Set(),'2026-12-24');assert.deepEqual([q.ready.length,q.review.length],[0,1])});
test('mensagem separa vencidos dos que vão vencer',()=>{const m=noticeMessage([{service:'SPDA',due_on:'2027-01-20',stage:'30'},{service:'PMOC',due_on:'2026-05-02',stage:'late'}]);assert.match(m,/vão vencer:\n• SPDA: 20\/01\/2027/);assert.match(m,/já vencidos:\n• PMOC: 02\/05\/2026/)});
test('telefone vira número de WhatsApp',()=>{assert.deepEqual(whatsappNumber('(31) 8000-0001'),{number:'5531980000001',landline:false});assert.deepEqual(whatsappNumber('(31) 3000-0001; (31) 3000-0002'),{number:'553130000001',landline:true});assert.equal(whatsappNumber('3000-0001'),null);assert.equal(whatsappNumber(null),null)});
test('banco: só gestor lê e grava avisos, sem repetir a etapa',async()=>{
 const db=new PGlite(),g='00000000-0000-4000-8000-000000000001',t='00000000-0000-4000-8000-000000000002';
 await db.exec(`create role anon;create role authenticated;create schema auth;grant usage on schema auth to authenticated;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('teste.uid',true),'')::uuid$$;
  create table public.profiles(id uuid primary key,role text);insert into public.profiles values('${g}','admin'),('${t}','technician');create schema pcm_private;grant usage on schema pcm_private to authenticated;
  create function pcm_private.is_admin() returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles where id=auth.uid() and role='admin')$$;
  create table public.laudos(id uuid primary key default gen_random_uuid(),client_name text,service text,due_on date);insert into public.laudos(id,client_name,service,due_on) values('${g}','X','SPDA','2027-01-01');`);
 await db.exec(await readFile(new URL('../docs/sql/laudos-avisos.sql',import.meta.url),'utf8'));
 const add=()=>db.query("insert into laudo_avisos(laudo_id,due_on,stage,result) values($1,'2027-01-01','30','sent')",[g]);
 await db.exec(`select set_config('teste.uid','${t}',false);set role authenticated`);await assert.rejects(add());await assert.rejects(db.query("insert into laudo_contatos(client_name) values('X')"));
 await db.exec(`select set_config('teste.uid','${g}',false)`);await add();await assert.rejects(add());assert.equal((await db.query('select created_by from laudo_avisos')).rows[0].created_by,g);
 await db.exec(`select set_config('teste.uid','${t}',false)`);assert.equal((await db.query('select * from laudo_avisos')).rows.length,0);
 await db.exec('reset role;set role anon');await assert.rejects(db.query('select * from laudo_avisos'))});
test('Vendas mantém vencidos até 90 dias, a vencer e sem data',()=>{
 const v=d=>laudoNoControle(d,'2026-12-25');
 assert.deepEqual([v('2026-09-26'),v('2026-09-25'),v('2027-05-01'),v(null)],[true,false,true,true]);
});

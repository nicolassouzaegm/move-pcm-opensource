// Quem lê a fonte do MOVE AI: executa o SQL do repositório num Postgres em memória.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {isDenied,operationalSummary} from '../src/domain/move-ai.mjs';

const sql=async f=>readFile(new URL('../docs/'+f,import.meta.url),'utf8');
const gestor='00000000-0000-4000-8000-000000000001',tecnico='00000000-0000-4000-8000-000000000002',inativo='00000000-0000-4000-8000-000000000003';
test('consulta gerencial: só administrador ativo',async()=>{
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema pcm_private;grant usage on schema pcm_private to authenticated;
  create schema auth;grant usage on schema auth to authenticated;create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('teste.uid',true),'')::uuid$$;`);
 await db.exec(await sql('database/001_pcm_foundation.sql'));
 await db.exec((await sql('sql/administrative-operations.sql')).split('\n').filter(l=>/pcm_private\.is_admin\(\) (returns|from|to)/.test(l)).join('\n'));
 await db.exec(await sql('sql/023-management-profile-role.sql'));
 await db.exec('revoke all on function public.pcm_management_snapshot() from public,anon;grant execute on function public.pcm_management_snapshot() to authenticated');
 await db.exec(`insert into auth.users values('${gestor}'),('${tecnico}'),('${inativo}');
  insert into public.profiles(id,name,role,active) values('${gestor}','G','admin',true),('${tecnico}','T','technician',true),('${inativo}','I','admin',false);`);
 const como=async(papel,uid='')=>db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 const consultar=()=>db.query('select public.pcm_management_snapshot() s').then(r=>r.rows[0].s);
 await como('authenticated',gestor);
 assert.equal(operationalSummary(await consultar()).equipment.active,0);
 for(const uid of [tecnico,inativo,'']){await como('authenticated',uid);await assert.rejects(consultar(),e=>isDenied(e))}
 await como('anon');await assert.rejects(consultar(),e=>isDenied(e));
});

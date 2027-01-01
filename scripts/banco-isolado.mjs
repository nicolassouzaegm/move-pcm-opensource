// Monta, em memória (PGlite) e sem rede, um Postgres com a estrutura, as funções, os gatilhos e as regras de acesso
// lidas da produção (docs/sql/esquema-completo.sql). Login, Storage, cofre, fila e agendador são imitações mínimas.
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';

const BASE=`create role anon;create role authenticated;create role service_role bypassrls;
create schema extensions;create extension pgcrypto schema extensions;grant usage on schema extensions,public to anon,authenticated,service_role;
alter default privileges revoke execute on functions from public;
create schema auth;grant usage on schema auth to anon,authenticated,service_role;
create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb,raw_app_meta_data jsonb,created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('teste.uid',true),'')::uuid$$;
create function auth.role() returns text language sql stable as $$select current_user::text$$;
create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('sub',auth.uid(),'role',current_user)$$;
grant execute on all functions in schema auth to anon,authenticated,service_role;
create schema storage;grant usage on schema storage to anon,authenticated,service_role;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner uuid,owner_id text,metadata jsonb,created_at timestamptz default now());
alter table storage.objects enable row level security;grant select,insert,update,delete on storage.objects to anon,authenticated,service_role;grant select on storage.buckets to authenticated,service_role;
create function storage.foldername(n text) returns text[] language sql immutable as $$select (string_to_array(n,'/'))[1:greatest(cardinality(string_to_array(n,'/'))-1,0)]$$;
grant execute on function storage.foldername(text) to anon,authenticated,service_role;
create schema vault;create table vault.secrets(name text,decrypted_secret text);create view vault.decrypted_secrets as select * from vault.secrets;
create function vault.create_secret(s text,n text) returns void language sql as $$insert into vault.secrets values(n,s)$$;
create schema net;create table net.chamadas(url text);
create function net.http_post(url text,body jsonb default '{}',params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds int default 0) returns bigint language sql as $$insert into net.chamadas values(url);select 1::bigint$$;
set check_function_bodies=off;`;

/** Lê o arquivo por blocos "--@ ordem". Devolve o banco pronto; quem chama fecha. */
export async function montarBanco(sql=readFileSync(new URL('../docs/sql/esquema-completo.sql',import.meta.url),'utf8')){
 const db=new PGlite({extensions:{pgcrypto}});
 await db.exec(BASE);
 for(const bloco of sql.split(/^--@ /m).slice(1)){
  const ordem=Number.parseInt(bloco),corpo=bloco.slice(bloco.indexOf('\n')+1);
  try{await db.exec(corpo)}catch(e){await db.close();throw new Error(`bloco ${ordem}: ${e.message}`)}
 }
 return db;
}

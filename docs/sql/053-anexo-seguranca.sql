-- 10-4: certificado ou ASO anexado ao registro de segurança. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: uma tabela, um bucket privado (PDF ou JPEG, até 5 MB) e duas políticas. Anexo não se apaga.
-- Retorno: 053-anexo-seguranca-retorno.sql. Ensaiada em tests/anexo-seguranca-banco.test.mjs.
create table public.safety_files (
  id bigint generated always as identity primary key,
  record_id bigint not null references public.safety_records(id),
  path text not null unique,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index safety_files_record on public.safety_files (record_id);

create function pcm_private.safety_file_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'O anexo não pode ser alterado nem apagado';
end $$;
create trigger safety_file_guard before update or delete on public.safety_files for each row execute function pcm_private.safety_file_guard();

alter table public.safety_files enable row level security;
revoke all on public.safety_files from anon, authenticated;
grant select on public.safety_files to authenticated;
grant select, insert on public.safety_files to service_role;
-- A própria pessoa só enxerga o anexo de um registro que ela já pode ler.
create policy safety_files_read on public.safety_files for select to authenticated using (
  (select pcm_private.is_admin()) or exists (select 1 from public.safety_records r where r.id = safety_files.record_id));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('pcm-safety','pcm-safety',false,5242880,array['application/pdf','image/jpeg']) on conflict (id) do nothing;
create policy pcm_safety_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'pcm-safety' and (select pcm_private.is_admin()) and name ~ '^[0-9]{1,18}/[0-9a-f-]{36}[.](pdf|jpg)$');
create policy pcm_safety_read on storage.objects for select to authenticated using (
  bucket_id = 'pcm-safety' and ((select pcm_private.is_admin()) or exists (select 1 from public.safety_files f where f.path = objects.name)));

create function public.pcm_add_safety_file(p_record bigint, p_path text) returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if p_path is null or p_path not like p_record::text || '/%'
     or not exists (select 1 from storage.objects where bucket_id = 'pcm-safety' and name = p_path) then raise exception 'O arquivo não foi recebido'; end if;
  if not exists (select 1 from public.safety_records where id = p_record and voided_at is null) then raise exception 'Registro anulado ou inexistente'; end if;
  insert into public.safety_files (record_id, path, created_by) values (p_record, p_path, (select auth.uid())) returning id into v;
  return v;
end $$;
revoke all on function public.pcm_add_safety_file(bigint, text), pcm_private.safety_file_guard() from public, anon;
grant execute on function public.pcm_add_safety_file(bigint, text) to authenticated;

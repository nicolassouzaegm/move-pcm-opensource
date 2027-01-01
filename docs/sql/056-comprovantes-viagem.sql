-- 07-5: comprovante (PDF ou foto) anexado a uma viagem guardada.
-- Aditiva: uma tabela, um bucket privado (PDF ou JPEG, até 5 MB), duas políticas e uma função. Anexo não se apaga.
-- Retorno: 056-comprovantes-viagem-retorno.sql. Ensaiada em tests/comprovante-viagem-banco.test.mjs.
create table public.trip_files (
  id bigint generated always as identity primary key,
  trip_id bigint not null references public.trip_records(id),
  path text not null unique,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index trip_files_trip on public.trip_files (trip_id);

create function pcm_private.trip_file_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'O comprovante não pode ser alterado nem apagado';
end $$;
create trigger trip_file_guard before update or delete on public.trip_files for each row execute function pcm_private.trip_file_guard();

alter table public.trip_files enable row level security;
revoke all on public.trip_files from anon, authenticated;
grant select on public.trip_files to authenticated;
grant select, insert on public.trip_files to service_role;
create policy trip_files_read on public.trip_files for select to authenticated using ((select pcm_private.is_admin()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('pcm-trips','pcm-trips',false,5242880,array['application/pdf','image/jpeg']) on conflict (id) do nothing;
create policy pcm_trips_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'pcm-trips' and (select pcm_private.is_admin()) and name ~ '^[0-9]{1,18}/[0-9a-f-]{36}[.](pdf|jpg)$');
create policy pcm_trips_read on storage.objects for select to authenticated using (
  bucket_id = 'pcm-trips' and (select pcm_private.is_admin()));

create function public.pcm_add_trip_file(p_trip bigint, p_path text) returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if p_path is null or p_path not like p_trip::text || '/%'
     or not exists (select 1 from storage.objects where bucket_id = 'pcm-trips' and name = p_path) then raise exception 'O arquivo não foi recebido'; end if;
  if not exists (select 1 from public.trip_records where id = p_trip and voided_at is null) then raise exception 'Viagem anulada ou inexistente'; end if;
  insert into public.trip_files (trip_id, path, created_by) values (p_trip, p_path, (select auth.uid())) returning id into v;
  return v;
end $$;
revoke all on function public.pcm_add_trip_file(bigint, text), pcm_private.trip_file_guard() from public, anon;
grant execute on function public.pcm_add_trip_file(bigint, text) to authenticated;

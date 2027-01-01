-- 1b-3c: anexo (PDF ou foto) no título do livro de contas.
-- Aditiva: uma tabela, um bucket privado (PDF ou JPEG, até 5 MB), duas políticas e uma função. Anexo não se apaga.
-- Retorno: 062-anexo-titulo-retorno.sql. Ensaiada em tests/anexo-titulo-banco.test.mjs.
create table public.fin_anexos (
  id bigint generated always as identity primary key,
  titulo_id bigint not null references public.fin_titulos(id),
  path text not null unique,
  criado_por uuid not null references public.profiles(id),
  criado_em timestamptz not null default now()
);
create index fin_anexos_titulo on public.fin_anexos (titulo_id);
create trigger fin_anexos_imutaveis before update or delete on public.fin_anexos for each row execute function fin_privado.so_acrescenta();
create trigger fin_anexos_sem_limpeza before truncate on public.fin_anexos for each statement execute function fin_privado.so_acrescenta();

alter table public.fin_anexos enable row level security;
revoke all on public.fin_anexos from anon, authenticated;
grant select on public.fin_anexos to authenticated;
grant select, insert on public.fin_anexos to service_role;
create policy leitura on public.fin_anexos for select to authenticated using ((select fin_privado.autorizado()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('pcm-finance','pcm-finance',false,5242880,array['application/pdf','image/jpeg']) on conflict (id) do nothing;
create policy pcm_finance_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'pcm-finance' and (select fin_privado.autorizado()) and name ~ '^[0-9]{1,18}/[0-9a-f-]{36}[.](pdf|jpg)$');
create policy pcm_finance_read on storage.objects for select to authenticated using (
  bucket_id = 'pcm-finance' and (select fin_privado.autorizado()));

create function public.fin_anexar(p_titulo bigint, p_path text) returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  perform fin_privado.exigir();
  if p_path is null or p_path not like p_titulo::text || '/%'
     or not exists (select 1 from storage.objects where bucket_id = 'pcm-finance' and name = p_path) then raise exception 'O arquivo não foi recebido'; end if;
  -- A trava impede que o título seja cancelado no meio do caminho.
  perform 1 from public.fin_titulos where id = p_titulo and cancelado_em is null for share;
  if not found then raise exception 'Título cancelado ou inexistente'; end if;
  insert into public.fin_anexos (titulo_id, path, criado_por) values (p_titulo, p_path, (select auth.uid())) returning id into v;
  perform fin_privado.anotar('titulo_anexar', jsonb_build_object('id', p_titulo, 'anexo', v));
  return v;
end $$;
revoke all on function public.fin_anexar(bigint, text) from public, anon;
grant execute on function public.fin_anexar(bigint, text) to authenticated;

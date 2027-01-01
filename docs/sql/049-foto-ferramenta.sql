-- 11-2: foto da ferramenta. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: uma coluna, um bucket privado só para JPEG e duas políticas. Fotos antigas não são apagadas.
-- Retorno: 049-foto-ferramenta-retorno.sql. Ensaiada em tests/ferramentas-foto-banco.test.mjs.
alter table public.tools add column photo_path text not null default '';

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('pcm-tools','pcm-tools',false,2097152,array['image/jpeg']) on conflict (id) do nothing;

create policy pcm_tool_photo_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'pcm-tools' and (select pcm_private.is_admin()) and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.]jpg$');
create policy pcm_tool_photo_read on storage.objects for select to authenticated using (
  bucket_id = 'pcm-tools' and ((select pcm_private.is_admin()) or exists (
    select 1 from public.tools t join public.profiles p on p.id = t.holder_id
    where t.photo_path = objects.name and p.id = (select auth.uid()) and p.active)));

create function public.pcm_set_tool_photo(p_tool uuid, p_path text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if p_path is null or p_path not like p_tool::text || '/%'
     or not exists (select 1 from storage.objects where bucket_id = 'pcm-tools' and name = p_path) then raise exception 'A foto não foi recebida'; end if;
  update public.tools set photo_path = p_path where id = p_tool;
  if not found then raise exception 'Ferramenta não encontrada'; end if;
end $$;
revoke all on function public.pcm_set_tool_photo(uuid, text) from public, anon;
grant execute on function public.pcm_set_tool_photo(uuid, text) to authenticated;

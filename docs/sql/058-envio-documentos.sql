-- 05-4: anotar que o PDF de uma OS ou proposta foi para o compartilhamento do aparelho. Não confirma entrega.
-- Aditiva: uma tabela (sem acesso direto) e duas funções. OS: gestão ou o técnico do atendimento. Proposta: quem acessa Vendas.
-- Retorno: 058-envio-documentos-retorno.sql. Ensaiada em tests/envio-documentos-banco.test.mjs.
create table public.document_sends (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('os', 'proposta')),
  ref uuid not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index document_sends_ref on public.document_sends (kind, ref, created_at desc);
alter table public.document_sends enable row level security;
revoke all on public.document_sends from anon, authenticated;

create function pcm_private.document_send_check(p_kind text, p_ref uuid) returns void language plpgsql stable set search_path = '' as $$
begin
  if p_kind = 'proposta' and not coalesce(vendas_privado.autorizado(), false) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('os', 'proposta') then
    if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  end if;
  if p_kind = 'os' then
    if not exists (select 1 from public.visits v join public.profiles p on p.id = (select auth.uid()) and p.active
      where v.id = p_ref and (p.role = 'admin' or v.technician_id = p.id)) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  elsif p_kind = 'proposta' then
    if not exists (select 1 from public.move_proposals where id = p_ref) then raise exception 'Proposta não encontrada'; end if;
  else
    raise exception 'Documento desconhecido';
  end if;
end $$;

create function public.pcm_log_document_send(p_kind text, p_ref uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pcm_private.document_send_check(p_kind, p_ref);
  insert into public.document_sends (kind, ref, created_by) values (p_kind, p_ref, (select auth.uid()));
end $$;

create function public.pcm_document_sends(p_kind text, p_ref uuid) returns table (sent_at timestamptz, sent_by text) language plpgsql stable security definer set search_path = '' as $$
begin
  perform pcm_private.document_send_check(p_kind, p_ref);
  return query select s.created_at, p.name::text from public.document_sends s join public.profiles p on p.id = s.created_by
    where s.kind = p_kind and s.ref = p_ref order by s.created_at desc, s.id desc limit 5;
end $$;

revoke all on function pcm_private.document_send_check(text, uuid), public.pcm_log_document_send(text, uuid), public.pcm_document_sends(text, uuid) from public, anon;
grant execute on function public.pcm_log_document_send(text, uuid), public.pcm_document_sends(text, uuid) to authenticated;

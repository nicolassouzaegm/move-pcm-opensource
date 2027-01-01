-- 10-3: APR e permissão de trabalho guardadas. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: não altera tabela existente. Ensaiada em tests/apr-banco.test.mjs. Retorno: 046-apr-guardada-retorno.sql.
-- É a cópia do que foi escrito na tela; a via que vale continua sendo a assinada em papel.
create table public.safety_documents (
  id bigint generated always as identity primary key,
  happened_on date not null,
  place text not null check (length(trim(place)) between 1 and 200),
  activity text not null check (length(trim(activity)) between 1 and 300),
  content jsonb not null check (octet_length(content::text) <= 60000),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create function pcm_private.safety_document_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'A APR guardada não pode ser alterada nem apagada';
end $$;
create trigger safety_document_guard before update or delete on public.safety_documents for each row execute function pcm_private.safety_document_guard();

alter table public.safety_documents enable row level security;
revoke all on public.safety_documents from anon, authenticated;
grant select on public.safety_documents to authenticated;
grant select, insert on public.safety_documents to service_role;
create policy safety_documents_read on public.safety_documents for select to authenticated using ((select pcm_private.is_admin()));

create function public.pcm_save_apr(p_content jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint; d date; local_ text; atividade text;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  d := (p_content->'apr'->>'data')::date;
  local_ := trim(coalesce(p_content->'apr'->>'local', ''));
  atividade := trim(coalesce(p_content->'apr'->>'atividade', ''));
  if d is null or local_ = '' or atividade = '' then raise exception 'Informe local, atividade e data'; end if;
  if exists (select 1 from public.safety_documents where happened_on = d and content = p_content) then raise exception 'Esta APR já está guardada'; end if;
  insert into public.safety_documents (happened_on, place, activity, content, created_by)
  values (d, local_, atividade, p_content, (select auth.uid())) returning id into v;
  return v;
end $$;

revoke all on function public.pcm_save_apr(jsonb), pcm_private.safety_document_guard() from public, anon;
grant execute on function public.pcm_save_apr(jsonb) to authenticated;

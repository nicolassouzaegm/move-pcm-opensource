-- 09-2: numeração e revisões da inspeção. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: não altera tabela existente. Ensaiada em tests/inspecao-banco.test.mjs. Retorno: 047-inspecao-numerada-retorno.sql.
-- Guarda os textos de cada revisão; as fotos ficam só no aparelho. Não é aprovação nem assinatura técnica.
create table public.inspection_documents (
  id bigint generated always as identity primary key,
  draft_id uuid not null,
  year integer not null,
  seq integer not null check (seq > 0),
  revision integer not null check (revision >= 0),
  client text not null check (length(trim(client)) between 1 and 200),
  equipment text not null check (length(trim(equipment)) between 1 and 200),
  inspected_on date not null,
  content jsonb not null check (octet_length(content::text) <= 200000),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (year, seq, revision),
  unique (draft_id, revision)
);

create function pcm_private.inspection_document_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'A revisão registrada não pode ser alterada nem apagada';
end $$;
create trigger inspection_document_guard before update or delete on public.inspection_documents for each row execute function pcm_private.inspection_document_guard();

alter table public.inspection_documents enable row level security;
revoke all on public.inspection_documents from anon, authenticated;
grant select on public.inspection_documents to authenticated;
grant select, insert on public.inspection_documents to service_role;
create policy inspection_documents_read on public.inspection_documents for select to authenticated using ((select pcm_private.is_admin()));

-- Repetir o mesmo conteúdo devolve a mesma revisão: um toque repetido após falha de rede não duplica.
create function public.pcm_register_inspection(p_draft uuid, p_content jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare ultima public.inspection_documents; a integer; s integer; r integer; d date; cliente text; equip text;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  d := (p_content->>'data')::date;
  cliente := trim(coalesce(p_content->>'cliente', ''));
  equip := trim(coalesce(p_content->>'equipamento', ''));
  if p_draft is null or d is null or cliente = '' or equip = '' then raise exception 'Informe cliente, equipamento e data'; end if;
  perform pg_advisory_xact_lock(hashtext('public.inspection_documents'));
  select * into ultima from public.inspection_documents where draft_id = p_draft order by revision desc limit 1;
  if ultima.id is not null and ultima.content = p_content then
    return jsonb_build_object('ano', ultima.year, 'sequencia', ultima.seq, 'revisao', ultima.revision);
  end if;
  if ultima.id is null then
    a := extract(year from now() at time zone 'America/Sao_Paulo');
    select coalesce(max(seq), 0) + 1 into s from public.inspection_documents where year = a;
    r := 0;
  else
    a := ultima.year; s := ultima.seq; r := ultima.revision + 1;
  end if;
  insert into public.inspection_documents (draft_id, year, seq, revision, client, equipment, inspected_on, content, created_by)
  values (p_draft, a, s, r, cliente, equip, d, p_content, (select auth.uid()));
  return jsonb_build_object('ano', a, 'sequencia', s, 'revisao', r);
end $$;

revoke all on function public.pcm_register_inspection(uuid, jsonb), pcm_private.inspection_document_guard() from public, anon;
grant execute on function public.pcm_register_inspection(uuid, jsonb) to authenticated;

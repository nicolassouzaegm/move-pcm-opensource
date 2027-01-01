-- 04a-4: marcar o que já foi faturado. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: não altera tabela existente. Não emite nada: registra a referência da nota ou do boleto feito fora daqui.
-- Retorno: 050-faturado-retorno.sql. Ensaiada em tests/faturado-banco.test.mjs.
create table public.billing_marks (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id),
  month date not null check (extract(day from month) = 1),
  items text[] not null check (cardinality(items) between 1 and 500),
  reference text not null check (length(trim(reference)) between 1 and 200),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  void_reason text
);
create index billing_marks_month on public.billing_marks (month);

-- A única mudança permitida é desfazer, uma vez, com motivo.
create function pcm_private.billing_mark_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.voided_at is null and new.voided_at is not null
     and (to_jsonb(new) - 'voided_at' - 'void_reason') = (to_jsonb(old) - 'voided_at' - 'void_reason') then return new; end if;
  raise exception 'A marcação de faturado não pode ser alterada nem apagada';
end $$;
create trigger billing_mark_guard before update or delete on public.billing_marks for each row execute function pcm_private.billing_mark_guard();

alter table public.billing_marks enable row level security;
revoke all on public.billing_marks from anon, authenticated;
grant select on public.billing_marks to authenticated;
grant select, insert, update on public.billing_marks to service_role;
create policy billing_marks_read on public.billing_marks for select to authenticated using ((select pcm_private.is_admin()));

create function public.pcm_mark_billed(p_client uuid, p_month date, p_items text[], p_reference text) returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint; ref text := trim(coalesce(p_reference, ''));
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if ref = '' then raise exception 'Informe o número da nota ou do boleto'; end if;
  if coalesce(cardinality(p_items), 0) = 0 or array_position(p_items, null) is not null then raise exception 'Nenhum atendimento para marcar'; end if;
  perform pg_advisory_xact_lock(hashtext('public.billing_marks'));
  if exists (select 1 from public.billing_marks where voided_at is null and items && p_items) then raise exception 'Algum destes atendimentos já está marcado como faturado. Atualize a tela'; end if;
  insert into public.billing_marks (client_id, month, items, reference, created_by)
  values (p_client, p_month, p_items, ref, (select auth.uid())) returning id into v;
  return v;
end $$;

create function public.pcm_void_billing_mark(p_id bigint, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then raise exception 'Informe o motivo'; end if;
  update public.billing_marks set voided_at = now(), void_reason = left(trim(p_reason), 300) where id = p_id and voided_at is null;
  if not found then raise exception 'Marcação não encontrada ou já desfeita'; end if;
end $$;

revoke all on function public.pcm_mark_billed(uuid, date, text[], text), public.pcm_void_billing_mark(bigint, text), pcm_private.billing_mark_guard() from public, anon;
grant execute on function public.pcm_mark_billed(uuid, date, text[], text), public.pcm_void_billing_mark(bigint, text) to authenticated;

-- 10: segurança do trabalho. Entrega de EPI e registros com validade (treinamento, autorização, ASO).
-- APLICADA NA PRODUÇÃO em 26/12/2026, com aprovação de Alex. Aditiva: não altera tabela existente.
-- Ensaiada em tests/seguranca-banco.test.mjs. Telas, APR, PT, ocorrências e anexos ficam para depois. Retorno: 043-seguranca-trabalho-retorno.sql.
-- Do ASO guarda só data e validade: nenhum resultado ou dado clínico.
create table public.safety_records (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles(id),
  kind text not null check (kind in ('epi','treinamento','autorizacao','aso')),
  title text not null check (length(trim(title)) between 1 and 120),
  issued_on date not null,
  expires_on date check (expires_on >= issued_on),
  -- CA do EPI, número do certificado ou referência do documento.
  reference text not null default '' check (length(reference) <= 80),
  note text not null default '' check (length(note) <= 500),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  -- Recebimento confirmado pela própria pessoa.
  acknowledged_at timestamptz,
  -- Registro errado não se apaga: anula-se com motivo.
  voided_at timestamptz,
  void_reason text check (length(trim(void_reason)) between 3 and 200)
);
create index safety_records_profile on public.safety_records (profile_id, expires_on);

create function pcm_private.safety_record_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.voided_at is null
     and (to_jsonb(new) - array['acknowledged_at','voided_at','void_reason']) = (to_jsonb(old) - array['acknowledged_at','voided_at','void_reason'])
     and (old.acknowledged_at is null or new.acknowledged_at is not distinct from old.acknowledged_at) then return new; end if;
  raise exception 'O registro de segurança não pode ser alterado nem apagado';
end $$;
create trigger safety_record_guard before update or delete on public.safety_records for each row execute function pcm_private.safety_record_guard();

alter table public.safety_records enable row level security;
revoke all on public.safety_records from anon, authenticated;
grant select on public.safety_records to authenticated;
grant select, insert, update on public.safety_records to service_role;
create policy safety_records_read on public.safety_records for select to authenticated using (
  (select pcm_private.is_admin())
  or (profile_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active)));

create function public.pcm_add_safety_record(p_profile uuid, p_kind text, p_title text, p_issued date, p_expires date, p_reference text default '', p_note text default '')
returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = p_profile and active) then raise exception 'Pessoa indisponível'; end if;
  if exists (select 1 from public.safety_records where profile_id = p_profile and kind = p_kind and title = trim(p_title) and issued_on = p_issued and voided_at is null) then
    raise exception 'Este registro já foi lançado';
  end if;
  insert into public.safety_records (profile_id, kind, title, issued_on, expires_on, reference, note, created_by)
  values (p_profile, p_kind, trim(p_title), p_issued, p_expires, coalesce(trim(p_reference), ''), coalesce(trim(p_note), ''), (select auth.uid())) returning id into v;
  return v;
end $$;

create function public.pcm_void_safety_record(p_id bigint, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  update public.safety_records set voided_at = now(), void_reason = trim(p_reason) where id = p_id and voided_at is null and length(trim(p_reason)) >= 3;
  if not found then raise exception 'Informe o motivo; um registro só é anulado uma vez'; end if;
end $$;

create function public.pcm_acknowledge_safety_record(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.safety_records set acknowledged_at = now()
   where id = p_id and profile_id = (select auth.uid()) and acknowledged_at is null and voided_at is null
     and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active);
  if not found then raise exception 'Não há confirmação pendente para você neste registro'; end if;
end $$;

revoke all on function public.pcm_add_safety_record(uuid, text, text, date, date, text, text), public.pcm_void_safety_record(bigint, text), public.pcm_acknowledge_safety_record(bigint), pcm_private.safety_record_guard() from public, anon;
grant execute on function public.pcm_add_safety_record(uuid, text, text, date, date, text, text), public.pcm_void_safety_record(bigint, text), public.pcm_acknowledge_safety_record(bigint) to authenticated;

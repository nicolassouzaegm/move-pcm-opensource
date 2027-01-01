-- 07-4: viagens guardadas (estimativa). APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: uma tabela. Guarda só os totais; o custo por hora de cada pessoa não é gravado.
-- Retorno: 055-viagens-retorno.sql. Ensaiada em tests/viagens-banco.test.mjs.
create table public.trip_records (
  id bigint generated always as identity primary key,
  happened_on date not null,
  title text not null check (length(trim(title)) between 1 and 160),
  total_cents bigint not null check (total_cents between 0 and 100000000000),
  content jsonb not null check (octet_length(content::text) <= 30000),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  voided_at timestamptz
);

-- A única mudança permitida é anular, uma vez.
create function pcm_private.trip_record_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.voided_at is null and new.voided_at is not null
     and (to_jsonb(new) - 'voided_at') = (to_jsonb(old) - 'voided_at') then return new; end if;
  raise exception 'A viagem guardada não pode ser alterada nem apagada';
end $$;
create trigger trip_record_guard before update or delete on public.trip_records for each row execute function pcm_private.trip_record_guard();

alter table public.trip_records enable row level security;
revoke all on public.trip_records from anon, authenticated;
grant select on public.trip_records to authenticated;
grant select, insert, update on public.trip_records to service_role;
create policy trip_records_read on public.trip_records for select to authenticated using ((select pcm_private.is_admin()));

create function public.pcm_save_trip(p_day date, p_title text, p_total bigint, p_content jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint; t text := trim(coalesce(p_title, ''));
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if p_day is null or t = '' or p_total is null then raise exception 'Informe a data e a descrição da viagem'; end if;
  perform pg_advisory_xact_lock(hashtext('public.trip_records'));
  if exists (select 1 from public.trip_records where voided_at is null and happened_on = p_day and lower(title) = lower(t) and total_cents = p_total) then raise exception 'Esta viagem já está guardada'; end if;
  insert into public.trip_records (happened_on, title, total_cents, content, created_by)
  values (p_day, t, p_total, p_content, (select auth.uid())) returning id into v;
  return v;
end $$;

create function public.pcm_void_trip(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  update public.trip_records set voided_at = now() where id = p_id and voided_at is null;
  if not found then raise exception 'Viagem não encontrada ou já anulada'; end if;
end $$;

revoke all on function public.pcm_save_trip(date, text, bigint, jsonb), public.pcm_void_trip(bigint), pcm_private.trip_record_guard() from public, anon;
grant execute on function public.pcm_save_trip(date, text, bigint, jsonb), public.pcm_void_trip(bigint) to authenticated;

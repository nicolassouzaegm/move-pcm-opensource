-- 10-2: ocorrências de segurança (quase acidente, condição insegura, incidente, acidente).
-- APLICADA NA PRODUÇÃO em 26/12/2026 (~23h40), após backup com restauração conferida. Aditiva: não altera tabela existente. Ensaiada em tests/ocorrencias-banco.test.mjs.
-- Retorno: 044-ocorrencias-retorno.sql.
-- É registro interno: não substitui CAT nem outra comunicação legal, e não guarda dado de saúde.
create table public.safety_incidents (
  id bigint generated always as identity primary key,
  reported_by uuid not null references public.profiles(id),
  happened_on date not null,
  kind text not null check (kind in ('quase_acidente','condicao_insegura','incidente','acidente')),
  place text not null check (length(trim(place)) between 1 and 160),
  description text not null check (length(trim(description)) between 10 and 1500),
  immediate_action text not null default '' check (length(immediate_action) <= 500),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid references public.profiles(id),
  action_taken text check (length(trim(action_taken)) between 3 and 1000),
  check ((closed_at is null) = (closed_by is null) and (closed_at is null) = (action_taken is null))
);
create index safety_incidents_reporter on public.safety_incidents (reported_by, happened_on);

create function pcm_private.safety_incident_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.closed_at is null and new.closed_at is not null
     and (to_jsonb(new) - array['closed_at','closed_by','action_taken']) = (to_jsonb(old) - array['closed_at','closed_by','action_taken']) then return new; end if;
  raise exception 'A ocorrência registrada não pode ser alterada nem apagada';
end $$;
create trigger safety_incident_guard before update or delete on public.safety_incidents for each row execute function pcm_private.safety_incident_guard();

alter table public.safety_incidents enable row level security;
revoke all on public.safety_incidents from anon, authenticated;
grant select on public.safety_incidents to authenticated;
grant select, insert, update on public.safety_incidents to service_role;
create policy safety_incidents_read on public.safety_incidents for select to authenticated using (
  (select pcm_private.is_admin())
  or (reported_by = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active)));

create function public.pcm_report_incident(p_happened date, p_kind text, p_place text, p_description text, p_action text default '')
returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  if not exists (select 1 from public.profiles where id = (select auth.uid()) and active) then raise exception 'Acesso restrito à equipe' using errcode = '42501'; end if;
  if p_happened > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data não pode ser futura'; end if;
  if exists (select 1 from public.safety_incidents where reported_by = (select auth.uid()) and happened_on = p_happened and description = trim(p_description)) then
    raise exception 'Esta ocorrência já foi registrada';
  end if;
  insert into public.safety_incidents (reported_by, happened_on, kind, place, description, immediate_action)
  values ((select auth.uid()), p_happened, p_kind, trim(p_place), trim(p_description), coalesce(trim(p_action), '')) returning id into v;
  return v;
end $$;

create function public.pcm_close_incident(p_id bigint, p_action text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  update public.safety_incidents set closed_at = now(), closed_by = (select auth.uid()), action_taken = trim(p_action)
   where id = p_id and closed_at is null and length(trim(p_action)) >= 3;
  if not found then raise exception 'Informe a providência; uma ocorrência só é encerrada uma vez'; end if;
end $$;

revoke all on function public.pcm_report_incident(date, text, text, text, text), public.pcm_close_incident(bigint, text), pcm_private.safety_incident_guard() from public, anon;
grant execute on function public.pcm_report_incident(date, text, text, text, text), public.pcm_close_incident(bigint, text) to authenticated;

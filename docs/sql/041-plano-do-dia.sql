-- 06b-3: plano do dia compartilhado entre aparelhos e visível ao técnico.
-- APLICADA NA PRODUÇÃO em 26/12/2026, com aprovação de Alex. Aditiva: não altera tabela existente.
-- Ensaiada em tests/plano-compartilhado.test.mjs. Retorno: 041-plano-do-dia-retorno.sql.
create table public.plan_day_items (
  -- Mesma chave da tela: 'p-<equipamento>|AAAA-MM' (preventiva), 't-<pendência>' ou 'e-<número>' (encaixe).
  id text primary key check (id ~ '^(p-[0-9a-f-]{36}\|\d{4}-\d{2}|t-[0-9a-f-]{36}|e-\d{1,20})$'),
  day date not null,
  note text not null default '' check (length(note) <= 200),
  -- Vazio: aparece para todos os técnicos ativos.
  technician_id uuid references public.profiles(id),
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now(),
  check ((id like 'e-%') = (note <> ''))
);
create index plan_day_items_day on public.plan_day_items (day);
alter table public.plan_day_items enable row level security;
revoke all on public.plan_day_items from anon, authenticated;
grant select on public.plan_day_items to authenticated;
grant select, insert, update, delete on public.plan_day_items to service_role;

create policy plan_day_read on public.plan_day_items for select to authenticated using (
  (select pcm_private.is_admin())
  or ((technician_id is null or technician_id = (select auth.uid()))
      and day >= (now() at time zone 'America/Sao_Paulo')::date - 7
      and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active and p.role = 'technician'))
);

-- Única forma de gravar pela tela. Sem dia, tira do plano (só a marcação; o serviço continua aberto).
create function public.pcm_set_plan_item(p_id text, p_day date, p_note text default '', p_technician uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if p_day is null then
    delete from public.plan_day_items where id = p_id;
    return;
  end if;
  if p_technician is not null and not exists (select 1 from public.profiles where id = p_technician and active and role = 'technician') then
    raise exception 'Técnico indisponível';
  end if;
  insert into public.plan_day_items (id, day, note, technician_id, updated_by)
  values (p_id, p_day, coalesce(trim(p_note), ''), p_technician, (select auth.uid()))
  on conflict (id) do update set day = excluded.day, note = excluded.note, technician_id = excluded.technician_id, updated_by = excluded.updated_by, updated_at = now();
end $$;
revoke all on function public.pcm_set_plan_item(text, date, text, uuid) from public, anon;
grant execute on function public.pcm_set_plan_item(text, date, text, uuid) to authenticated;

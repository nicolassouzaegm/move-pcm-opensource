-- 04a-5: valor mensal e data-base por cliente, e o histórico dos reajustes aplicados. Só a gestão lê e grava.
-- Aditiva: duas tabelas (sem acesso direto) e três funções. Retorno: 060-reajuste-contrato-retorno.sql.
create table public.contract_prices (
  client_id uuid primary key references public.clients(id),
  monthly_cents bigint not null check (monthly_cents > 0 and monthly_cents <= 99999999999),
  base_date date not null,
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now()
);
create table public.contract_adjustments (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id),
  old_cents bigint not null,
  new_cents bigint not null check (new_cents > 0),
  index_name text not null check (length(index_name) between 2 and 40),
  pct numeric(9,4) not null check (pct > -100 and pct < 1000),
  effective_date date not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (client_id, effective_date)
);
alter table public.contract_prices enable row level security;
alter table public.contract_adjustments enable row level security;
revoke all on public.contract_prices, public.contract_adjustments from anon, authenticated;

create function public.pcm_contract_prices() returns table (client_id uuid, client_name text, monthly_cents bigint, base_date date, last_index text, last_pct numeric, last_date date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  return query select p.client_id, c.name::text, p.monthly_cents, p.base_date, h.index_name, h.pct, h.effective_date
    from public.contract_prices p join public.clients c on c.id = p.client_id
    left join lateral (select a.index_name, a.pct, a.effective_date from public.contract_adjustments a where a.client_id = p.client_id order by a.effective_date desc limit 1) h on true
    order by c.name;
end $$;

create function public.pcm_set_contract_price(p_client uuid, p_cents bigint, p_base date) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  if p_client is null or p_cents is null or p_base is null then raise exception 'Informe cliente, valor e data'; end if;
  insert into public.contract_prices (client_id, monthly_cents, base_date, updated_by) values (p_client, p_cents, p_base, (select auth.uid()))
  on conflict (client_id) do update set monthly_cents = excluded.monthly_cents, base_date = excluded.base_date, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- Só aplica sobre o valor que a pessoa viu, e nunca duas vezes no mesmo aniversário.
create function public.pcm_apply_adjustment(p_client uuid, p_old bigint, p_index text, p_pct numeric, p_date date) returns bigint language plpgsql security definer set search_path = '' as $$
declare atual public.contract_prices; novo bigint;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  select * into atual from public.contract_prices where client_id = p_client for update;
  if not found then raise exception 'Cliente sem valor cadastrado'; end if;
  if atual.monthly_cents is distinct from p_old then raise exception 'O valor mudou. Atualize a tela'; end if;
  if p_date is null or p_date <= atual.base_date or date_trunc('month', p_date) > date_trunc('month', (now() at time zone 'America/Sao_Paulo')) then raise exception 'Ainda não é o mês do reajuste'; end if;
  novo := round(atual.monthly_cents * (1 + p_pct / 100));
  insert into public.contract_adjustments (client_id, old_cents, new_cents, index_name, pct, effective_date, created_by)
    values (p_client, atual.monthly_cents, novo, p_index, p_pct, p_date, (select auth.uid()));
  update public.contract_prices set monthly_cents = novo, base_date = p_date, updated_by = (select auth.uid()), updated_at = now() where client_id = p_client;
  return novo;
end $$;

revoke all on function public.pcm_contract_prices(), public.pcm_set_contract_price(uuid, bigint, date), public.pcm_apply_adjustment(uuid, bigint, text, numeric, date) from public, anon;
grant execute on function public.pcm_contract_prices(), public.pcm_set_contract_price(uuid, bigint, date), public.pcm_apply_adjustment(uuid, bigint, text, numeric, date) to authenticated;

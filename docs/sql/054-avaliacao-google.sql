-- 05-2: pedido de avaliação no Google, sem repetir. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: duas tabelas. O sistema não envia nada: guarda o link e a data em que a mensagem foi copiada.
-- Retorno: 054-avaliacao-google-retorno.sql. Ensaiada em tests/avaliacao-banco.test.mjs.
create table public.review_settings (
  unico boolean primary key default true check (unico),
  link text not null check (link ~ '^https://[^[:space:]]+$' and length(link) between 12 and 400),
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now()
);
create table public.review_requests (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id),
  requested_by uuid not null references public.profiles(id),
  requested_at timestamptz not null default now()
);
create index review_requests_client on public.review_requests (client_id, id desc);

alter table public.review_settings enable row level security;
alter table public.review_requests enable row level security;
revoke all on public.review_settings, public.review_requests from anon, authenticated;
grant select on public.review_settings, public.review_requests to authenticated;
grant select, insert, update on public.review_settings, public.review_requests to service_role;
create policy review_settings_read on public.review_settings for select to authenticated using ((select pcm_private.is_admin()));
create policy review_requests_read on public.review_requests for select to authenticated using ((select pcm_private.is_admin()));

create function public.pcm_set_review_link(p_link text) returns void language plpgsql security definer set search_path = '' as $$
declare l text := trim(coalesce(p_link, ''));
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if l !~ '^https://[^[:space:]]+$' or length(l) not between 12 and 400 then raise exception 'Cole o endereço completo, começando por https://'; end if;
  insert into public.review_settings (link, updated_by) values (l, (select auth.uid()))
  on conflict (unico) do update set link = excluded.link, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- p_again confirma um segundo pedido ao mesmo cliente; um toque repetido no mesmo dia nunca duplica.
create function public.pcm_record_review_request(p_client uuid, p_again boolean default false) returns void language plpgsql security definer set search_path = '' as $$
declare ultimo timestamptz;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if not exists (select 1 from public.clients where id = p_client) then raise exception 'Cliente não encontrado'; end if;
  perform pg_advisory_xact_lock(hashtext('public.review_requests' || p_client::text));
  select max(requested_at) into ultimo from public.review_requests where client_id = p_client;
  if ultimo is not null and (ultimo at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date then return; end if;
  if ultimo is not null and not coalesce(p_again, false) then raise exception 'Este cliente já recebeu o pedido'; end if;
  insert into public.review_requests (client_id, requested_by) values (p_client, (select auth.uid()));
end $$;

revoke all on function public.pcm_set_review_link(text), public.pcm_record_review_request(uuid, boolean) from public, anon;
grant execute on function public.pcm_set_review_link(text), public.pcm_record_review_request(uuid, boolean) to authenticated;

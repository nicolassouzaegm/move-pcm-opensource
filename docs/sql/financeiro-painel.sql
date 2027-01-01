-- Painel do Financeiro. Rodar uma vez, depois de financeiro.sql. Só cria coisas novas; nada da conciliação é alterado.
/* Cópia do extrato antigo, só para o painel. Fica fora da conciliação para nunca virar pendência nem lançamento no Auvo. */
create table public.fin_historico (
  id bigint generated always as identity primary key,
  data date not null,
  descricao text not null,
  valor_centavos bigint not null check (valor_centavos <> 0)
);
create index fin_historico_data on public.fin_historico (data);

create table public.fin_painel (
  unico boolean primary key default true check (unico),
  saldo_centavos bigint,
  saldo_em timestamptz,
  historico_inicio date, -- desde quando a cópia está completa
  erro text
);
insert into public.fin_painel default values;

/* O que o gestor ensinou ao painel sobre um nome do extrato. */
create table public.fin_painel_nomes (
  lado text not null check (lado in ('entrada','saida')),
  chave text not null check (length(chave) between 1 and 200),
  categoria_id uuid references public.fin_categorias(id),
  cliente boolean,
  primary key (lado, chave),
  check (case lado when 'entrada' then cliente is not null and categoria_id is null else categoria_id is not null and cliente is null end)
);

do $$ declare t text; begin
  foreach t in array array['fin_historico','fin_painel','fin_painel_nomes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated, service_role', t);
    execute format('create policy leitura on public.%I for select to authenticated using ((select fin_privado.autorizado()))', t);
  end loop;
end $$;

create function public.fin_painel_ensinar(p_lado text, p_chave text, p_categoria uuid, p_cliente boolean) returns void language plpgsql security definer set search_path='' as $$
begin
  perform fin_privado.exigir();
  insert into public.fin_painel_nomes (lado,chave,categoria_id,cliente) values (p_lado,p_chave,p_categoria,p_cliente)
  on conflict (lado,chave) do update set categoria_id=excluded.categoria_id, cliente=excluded.cliente;
  perform fin_privado.anotar('painel_ensinar', jsonb_build_object('lado',p_lado,'chave',p_chave,'categoria',p_categoria,'cliente',p_cliente));
end $$;

/* Recebe a consulta COMPLETA de um período e troca o que havia nele. */
create function public.fin_srv_historico(p_inicio date, p_fim date, p_itens jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(740013);
  delete from public.fin_historico where data between p_inicio and p_fim;
  insert into public.fin_historico (data,descricao,valor_centavos)
    select data,descricao,valor_centavos from jsonb_to_recordset(p_itens) x(data date, descricao text, valor_centavos bigint)
    where valor_centavos<>0 and data between p_inicio and p_fim;
  update public.fin_painel set historico_inicio=least(historico_inicio,p_inicio) where unico;
end $$;

create function public.fin_srv_painel(p_saldo bigint, p_erro text) returns void language sql security definer set search_path='' as $$
  update public.fin_painel set saldo_centavos=coalesce(p_saldo,saldo_centavos), saldo_em=case when p_saldo is null then saldo_em else clock_timestamp() end, erro=left(p_erro,300) where unico
$$;

revoke all on function public.fin_painel_ensinar(text,text,uuid,boolean), public.fin_srv_historico(date,date,jsonb), public.fin_srv_painel(bigint,text) from public, anon, authenticated;
grant execute on function public.fin_painel_ensinar(text,text,uuid,boolean) to authenticated;
grant execute on function public.fin_srv_historico(date,date,jsonb), public.fin_srv_painel(bigint,text) to service_role;

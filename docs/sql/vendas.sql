-- Módulo Vendas do PCM: tabelas, permissões, radar de licitações e agenda. Tudo começa com "vendas_"; nada do PCM é alterado.
-- Só gestor ativo lê e grava. As funções vendas_srv_* são exclusivas do servidor (função vendas-radar).
create schema if not exists vendas_privado;
revoke all on schema vendas_privado from public, anon, authenticated;
grant usage on schema vendas_privado to authenticated, service_role;

create table public.vendas_licitacoes (
  id text primary key, -- número de controle do PNCP, ou FIEMG- e o número do processo
  objeto text not null,
  orgao text not null,
  municipio text not null default '',
  km integer, -- distância em linha reta de Governador Valadares
  modalidade text not null default '',
  valor numeric(16,2),
  encerra timestamptz,
  link text not null check (link like 'https://pncp.gov.br/%' or link like 'https://compras.fiemg.com.br/%'),
  servicos text[] not null,
  aberta boolean not null default true, -- falso quando o órgão suspende, revoga ou anula
  situacao text not null default 'nova' check (situacao in ('nova','interesse','descartada')),
  encontrada_em timestamptz not null default now(),
  vista_em timestamptz not null default now()
);
create index vendas_licitacoes_encerra on public.vendas_licitacoes (encerra);

create table public.vendas_negocios (
  id uuid primary key default gen_random_uuid(),
  cliente text not null check (length(trim(cliente)) between 1 and 200),
  servico text not null check (length(trim(servico)) between 1 and 200),
  contato text not null default '' check (length(contato) <= 120),
  telefone text not null default '' check (length(telefone) <= 40),
  email text not null default '' check (length(email) <= 160),
  origem text not null default 'Indicação' check (origem in ('Indicação','Licitação','Site ou Google','Cliente antigo','Outro')),
  valor numeric(14,2) check (valor >= 0),
  etapa text not null default 'novo' check (etapa in ('novo','proposta','negociando','ganho','perdido')),
  proximo_contato date,
  observacoes text not null default '' check (length(observacoes) <= 4000),
  licitacao_id text unique references public.vendas_licitacoes(id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  fechado_em timestamptz
);

create table public.vendas_ajustes (
  unico boolean primary key default true check (unico),
  raio_km integer check (raio_km between 1 and 2000), -- vazio: Minas inteira
  servicos_ocultos text[] not null default '{}'
);
insert into public.vendas_ajustes (raio_km) values (300);

-- Distância em linha reta de Governador Valadares. Preenchida por docs/sql/vendas_municipios.sql.
create table vendas_privado.municipios (
  ibge text primary key,
  uf text not null,
  km integer not null
);

create table public.vendas_buscas (
  id bigint generated always as identity primary key,
  iniciada_em timestamptz not null default now(),
  concluida_em timestamptz,
  lidas integer not null default 0,
  novas integer not null default 0,
  falhas integer not null default 0
);
-- Fila da busca em andamento: o portal é lento, então cada chamada lê só algumas páginas.
create table public.vendas_paginas (
  uf text not null, -- estado, ou FIEMG para o portal do Sesi e do Senai
  modalidade integer not null,
  pagina integer not null,
  busca_id bigint not null references public.vendas_buscas(id),
  estado text not null default 'pendente' check (estado in ('pendente','lendo','lida','falhou')),
  tentativas integer not null default 0,
  reservada_em timestamptz,
  primary key (uf, modalidade, pagina)
);

create function vendas_privado.autorizado() returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.profiles where id=(select auth.uid()) and active and role='admin')
$$;

do $$ declare t text; begin
  foreach t in array array['vendas_licitacoes','vendas_negocios','vendas_ajustes','vendas_buscas','vendas_paginas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
  foreach t in array array['vendas_licitacoes','vendas_negocios','vendas_ajustes','vendas_buscas'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy gestor on public.%I for all to authenticated using ((select vendas_privado.autorizado())) with check ((select vendas_privado.autorizado()))', t);
  end loop;
end $$;
grant update (situacao) on public.vendas_licitacoes to authenticated;
grant update (raio_km, servicos_ocultos) on public.vendas_ajustes to authenticated;
grant insert (cliente,servico,contato,telefone,email,origem,valor,etapa,proximo_contato,observacoes),
      update (cliente,servico,contato,telefone,email,origem,valor,etapa,proximo_contato,observacoes), delete
  on public.vendas_negocios to authenticated;

create function vendas_privado.carimbar_negocio() returns trigger language plpgsql set search_path='' as $$
begin
  new.atualizado_em := now();
  if new.etapa in ('ganho','perdido') then
    if tg_op='INSERT' or old.etapa is distinct from new.etapa then new.fechado_em := now(); end if;
    new.proximo_contato := null;
  else new.fechado_em := null; end if;
  return new;
end $$;
create trigger vendas_negocios_carimbo before insert or update on public.vendas_negocios for each row execute function vendas_privado.carimbar_negocio();

-- ---------- Funções da tela ----------
create function public.vendas_tenho_acesso() returns boolean language sql stable security definer set search_path='' as $$
  select vendas_privado.autorizado()
$$;

/* Marca o interesse e abre o negócio de uma vez. Repetir devolve o mesmo negócio. */
create function public.vendas_ter_interesse(p_licitacao text) returns uuid language plpgsql security definer set search_path='' as $$
declare l public.vendas_licitacoes; v uuid;
begin
  if not vendas_privado.autorizado() then raise exception 'Acesso restrito' using errcode='42501'; end if;
  update public.vendas_licitacoes set situacao='interesse' where id=p_licitacao returning * into l;
  if l.id is null then raise exception 'Licitação não encontrada'; end if;
  insert into public.vendas_negocios (cliente,servico,origem,valor,licitacao_id)
    values (left(l.orgao,200), left(array_to_string(l.servicos,', '),200), 'Licitação', case when l.valor>0 and l.valor<1e12 then l.valor end, l.id)
    on conflict (licitacao_id) do nothing;
  select id into v from public.vendas_negocios where licitacao_id=l.id;
  return v;
end $$;

/* Estados com pelo menos uma cidade dentro da distância escolhida em Ajustes. Sem distância, só Minas. */
create function vendas_privado.estados() returns setof text language sql stable security definer set search_path='' as $$
  select 'MG' union select m.uf from vendas_privado.municipios m where m.km <= (select raio_km from public.vendas_ajustes)
$$;

create function vendas_privado.iniciar_busca() returns bigint language plpgsql security definer set search_path='' as $$
declare v bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(740021);
  select id into v from public.vendas_buscas where concluida_em is null and iniciada_em > now()-interval '2 hours' order by id desc limit 1;
  if v is not null then return v; end if;
  delete from public.vendas_paginas;
  insert into public.vendas_buscas default values returning id into v;
  -- Concorrência (4 e 5), pregão (6 e 7), dispensa (8), inexigibilidade (9) e credenciamento (12).
  insert into public.vendas_paginas (uf,modalidade,pagina,busca_id) select e, m, 1, v from vendas_privado.estados() e, unnest(array[4,5,6,7,8,9,12]) m;
  insert into public.vendas_paginas (uf,modalidade,pagina,busca_id) values ('FIEMG',0,1,v); -- lida de uma vez
  return v;
end $$;

/* Distância maior pode alcançar outro estado: procura na hora, sem esperar o dia seguinte. */
create function vendas_privado.raio_mudou() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists (select 1 from vendas_privado.municipios m where m.uf<>'MG' and m.km <= new.raio_km
             and not exists (select 1 from public.vendas_paginas p where p.uf=m.uf)) then
    update public.vendas_buscas set concluida_em=now() where concluida_em is null;
    perform vendas_privado.iniciar_busca();
  end if;
  return null;
end $$;
create trigger vendas_ajustes_raio after update of raio_km on public.vendas_ajustes for each row when (new.raio_km is distinct from old.raio_km) execute function vendas_privado.raio_mudou();

create function public.vendas_buscar_agora() returns bigint language plpgsql security definer set search_path='' as $$
begin
  if not vendas_privado.autorizado() then raise exception 'Acesso restrito' using errcode='42501'; end if;
  if exists (select 1 from public.vendas_buscas where concluida_em > now()-interval '15 minutes') then
    raise exception 'A última busca acabou agora há pouco. Espere alguns minutos.';
  end if;
  return vendas_privado.iniciar_busca();
end $$;

-- ---------- Funções do servidor ----------
create function public.vendas_srv_segredo_ok(p_segredo text) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from vault.decrypted_secrets where name='vendas_cron' and decrypted_secret=p_segredo)
$$;

/* No máximo 6 páginas por chamada (uma por minuto): acima disso o portal recusa com erro 429. */
create function public.vendas_srv_reservar(p_limite integer) returns table (busca_id bigint, uf text, modalidade integer, pagina integer) language sql security definer set search_path='' as $$
  update public.vendas_paginas p set estado='lendo', tentativas=p.tentativas+1, reservada_em=now()
  from (select x.uf, x.modalidade, x.pagina from public.vendas_paginas x
        where x.estado='pendente' or (x.estado='lendo' and x.reservada_em < now()-interval '4 minutes')
        order by x.pagina, x.uf, x.modalidade limit least(p_limite,6) for update skip locked) q
  where p.uf=q.uf and p.modalidade=q.modalidade and p.pagina=q.pagina
  returning p.busca_id, p.uf, p.modalidade, p.pagina
$$;

/* Fecha a busca quando não sobra página para ler. Se leu tudo, tira da lista o que não apareceu mais, por ter saído do portal ou do filtro. */
create function vendas_privado.fechar_busca(p_busca bigint) returns void language plpgsql security definer set search_path='' as $$
declare v_inicio timestamptz; v_falhas integer;
begin
  if exists (select 1 from public.vendas_paginas where busca_id=p_busca and estado in ('pendente','lendo')) then return; end if;
  update public.vendas_buscas set concluida_em=now(), falhas=(select count(*) from public.vendas_paginas where busca_id=p_busca and estado='falhou')
   where id=p_busca and concluida_em is null returning iniciada_em, falhas into v_inicio, v_falhas;
  if v_falhas=0 then
    update public.vendas_licitacoes set aberta=false where aberta and situacao='nova' and vista_em < v_inicio;
  end if;
end $$;

create function public.vendas_srv_salvar(p_busca bigint, p_uf text, p_modalidade integer, p_pagina integer, p_total_paginas integer, p_lidas integer, p_itens jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare v_novas integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(740022);
  update public.vendas_paginas set estado='lida' where busca_id=p_busca and uf=p_uf and modalidade=p_modalidade and pagina=p_pagina and estado='lendo';
  if not found then return; end if; -- resposta atrasada de uma busca antiga ou repetida
  if p_pagina=1 and p_total_paginas>1 then
    insert into public.vendas_paginas (uf,modalidade,pagina,busca_id) select p_uf, p_modalidade, n, p_busca from generate_series(2, least(p_total_paginas,400)) n on conflict do nothing;
  end if;
  with itens as (
    select distinct on (id) * from jsonb_to_recordset(p_itens) as x(id text, objeto text, orgao text, municipio text, ibge text, modalidade text, valor numeric, encerra timestamptz, link text, servicos text[], aberta boolean)
  ), gravadas as (
    insert into public.vendas_licitacoes as l (id,objeto,orgao,municipio,km,modalidade,valor,encerra,link,servicos,aberta)
    select id,objeto,orgao,coalesce(municipio,'')||case when p_uf not in ('MG','FIEMG') then '/'||p_uf else '' end,(select m.km from vendas_privado.municipios m where m.ibge=itens.ibge),coalesce(modalidade,''),valor,encerra,link,servicos,aberta from itens
     where aberta or exists (select 1 from public.vendas_licitacoes e where e.id=itens.id)
    on conflict (id) do update set objeto=excluded.objeto, valor=excluded.valor, encerra=excluded.encerra, servicos=excluded.servicos, aberta=excluded.aberta, vista_em=now()
    returning (xmax=0) as nova
  ) select count(*) filter (where nova) into v_novas from gravadas;
  update public.vendas_buscas set lidas=lidas+p_lidas, novas=novas+v_novas where id=p_busca;
  perform vendas_privado.fechar_busca(p_busca);
end $$;

create function public.vendas_srv_falhou(p_busca bigint, p_uf text, p_modalidade integer, p_pagina integer) returns void language plpgsql security definer set search_path='' as $$
begin
  update public.vendas_paginas set estado=case when tentativas>=4 then 'falhou' else 'pendente' end
   where busca_id=p_busca and uf=p_uf and modalidade=p_modalidade and pagina=p_pagina and estado='lendo';
  perform vendas_privado.fechar_busca(p_busca);
end $$;

-- ---------- Permissões das funções ----------
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='vendas_privado' or (n.nspname='public' and p.proname like 'vendas\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function vendas_privado.autorizado(), public.vendas_tenho_acesso(), public.vendas_ter_interesse(text), public.vendas_buscar_agora() to authenticated;
grant execute on function public.vendas_srv_segredo_ok(text), public.vendas_srv_reservar(integer), public.vendas_srv_falhou(bigint,text,integer,integer),
  public.vendas_srv_salvar(bigint,text,integer,integer,integer,integer,jsonb) to service_role;

-- ---------- Agenda ----------
select vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'vendas_cron')
 where not exists (select 1 from vault.secrets where name='vendas_cron');

/* A cada minuto: chama o servidor só se houver página para ler e nenhuma leitura em curso. */
create function vendas_privado.tique() returns void language plpgsql security definer set search_path='' as $$
begin
  if exists (select 1 from public.vendas_paginas where estado='lendo' and reservada_em > now()-interval '4 minutes')
     or not exists (select 1 from public.vendas_paginas where estado in ('pendente','lendo')) then return; end if;
  perform net.http_post(url:='https://your-project-ref.supabase.co/functions/v1/vendas-radar', body:='{}'::jsonb,
    headers:=jsonb_build_object('Content-Type','application/json','x-vendas-cron',(select decrypted_secret from vault.decrypted_secrets where name='vendas_cron')),
    timeout_milliseconds:=140000);
end $$;
revoke all on function vendas_privado.tique() from public, anon, authenticated;
select cron.schedule('vendas-radar-inicio','0 9 * * 1-5','select vendas_privado.iniciar_busca()'); -- 6h em Brasília
select cron.schedule('vendas-radar-leitura','* * * * *','select vendas_privado.tique()');

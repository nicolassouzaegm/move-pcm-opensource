-- Módulo Financeiro do PCM: tabelas, permissões e travas. Tudo começa com "fin_"; nada do PCM é alterado.
-- Regra geral: quem está logado só lê. Toda gravação passa por função que confere acesso e registra autoria.
create schema if not exists fin_privado;
revoke all on schema fin_privado from public, anon, authenticated;
grant usage on schema fin_privado to authenticated, service_role;

create table public.fin_categorias (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  orientacao text not null default '' check (length(orientacao) <= 1200),
  auvo_id uuid,
  lancavel boolean not null default true,
  ativa boolean not null default true
);
create unique index fin_categorias_nome on public.fin_categorias (lower(nome));

create table public.fin_regras (
  id uuid primary key default gen_random_uuid(),
  modo text not null check (modo in ('exata','contem')),
  padrao text not null check (length(padrao) >= case when modo='contem' then 5 else 3 end),
  valor_centavos bigint check (valor_centavos > 0),
  categoria_id uuid not null references public.fin_categorias(id),
  unique nulls not distinct (modo, padrao, valor_centavos)
);

create table public.fin_movimentacoes (
  id uuid primary key default gen_random_uuid(),
  id_inter text,
  data date not null,
  descricao text not null check (length(trim(descricao)) > 0),
  valor_centavos bigint not null check (valor_centavos <> 0),
  categoria_id uuid references public.fin_categorias(id),
  origem_categoria text check (origem_categoria in ('manual','regra','historico')),
  observacao text not null default '' check (length(observacao) <= 900),
  auvo_codigo bigint unique,
  importado_em timestamptz not null default now()
);
create unique index fin_movimentacoes_id_inter on public.fin_movimentacoes (id_inter, data, valor_centavos) where id_inter is not null;
create index fin_movimentacoes_data on public.fin_movimentacoes (data desc, valor_centavos);

create table public.fin_contas_auvo (
  codigo bigint primary key,
  descricao text not null default '',
  pago_centavos bigint not null check (pago_centavos > 0),
  data_pagamento date not null,
  categoria_auvo uuid,
  primeira_vez_em timestamptz not null default clock_timestamp(),
  visto_em timestamptz not null default clock_timestamp()
);
create index fin_contas_auvo_data on public.fin_contas_auvo (data_pagamento, pago_centavos);

create table public.fin_envios (
  id uuid primary key default gen_random_uuid(),
  lote uuid not null,
  movimentacao_id uuid not null references public.fin_movimentacoes(id),
  estado text not null default 'na_fila' check (estado in ('na_fila','enviando','confirmado','incerto','recusado','cancelado')),
  auvo_codigo bigint,
  erro text,
  criado_por uuid not null references auth.users(id),
  criado_em timestamptz not null default clock_timestamp(),
  iniciado_em timestamptz,
  terminado_em timestamptz
);
-- A trava principal: uma despesa só pode ter um envio que valeu ou que talvez tenha valido.
create unique index fin_envios_sem_duplicidade on public.fin_envios (movimentacao_id) where estado not in ('recusado','cancelado');
create unique index fin_envios_codigo on public.fin_envios (auvo_codigo) where auvo_codigo is not null;
create index fin_envios_fila on public.fin_envios (criado_em) where estado in ('na_fila','enviando');

create table public.fin_eventos (
  id bigint generated always as identity primary key,
  quando timestamptz not null default clock_timestamp(),
  quem uuid,
  acao text not null,
  detalhe jsonb not null default '{}'
);

create table public.fin_sincronizacoes (
  fonte text primary key check (fonte in ('inter','auvo')),
  ultimo_ok timestamptz,
  ultima_tentativa timestamptz,
  inicio date, -- período coberto pela última consulta que deu certo
  fim date,
  quantidade integer not null default 0,
  erro text
);
insert into public.fin_sincronizacoes (fonte) values ('inter'), ('auvo');

create table public.fin_ajustes (
  unico boolean primary key default true check (unico),
  envio_liberado boolean not null default false,
  fornecedor_auvo_id uuid,
  conta_auvo_id uuid
);
insert into public.fin_ajustes default values;

-- Acesso: gestor ativo do PCM.
create function fin_privado.autorizado() returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.profiles where id=(select auth.uid()) and active and role='admin')
$$;
create function fin_privado.exigir() returns void language plpgsql stable set search_path='' as $$
begin if not fin_privado.autorizado() then raise exception 'Acesso restrito' using errcode='42501'; end if; end $$;
create function fin_privado.anotar(p_acao text, p_detalhe jsonb) returns void language sql security definer set search_path='' as $$
  insert into public.fin_eventos (quem, acao, detalhe) values ((select auth.uid()), p_acao, p_detalhe)
$$;

-- Histórico e envios não podem ser reescritos, nem por engano no servidor.
create function fin_privado.so_acrescenta() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'O histórico não pode ser alterado nem apagado'; end $$;
create trigger fin_eventos_imutaveis before update or delete on public.fin_eventos for each row execute function fin_privado.so_acrescenta();
create trigger fin_eventos_sem_limpeza before truncate on public.fin_eventos for each statement execute function fin_privado.so_acrescenta();
create trigger fin_envios_sem_apagar before delete on public.fin_envios for each row execute function fin_privado.so_acrescenta();
create trigger fin_envios_sem_limpeza before truncate on public.fin_envios for each statement execute function fin_privado.so_acrescenta();

do $$ declare t text; begin
  foreach t in array array['fin_categorias','fin_regras','fin_movimentacoes','fin_contas_auvo','fin_envios','fin_eventos','fin_sincronizacoes','fin_ajustes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy leitura on public.%I for select to authenticated using ((select fin_privado.autorizado()))', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- ---------- Funções da tela ----------
create function public.fin_classificar(p_ids uuid[], p_categoria uuid, p_observacao text default null, p_origem text default 'manual')
returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  perform fin_privado.exigir();
  if p_categoria is not null and not exists (select 1 from public.fin_categorias where id=p_categoria and ativa) then
    raise exception 'Categoria indisponível';
  end if;
  -- Depois de entrar na fila, a despesa não muda mais: o que foi conferido é o que vai.
  if exists (select 1 from public.fin_envios where movimentacao_id=any(p_ids) and estado not in ('recusado','cancelado')) then
    raise exception 'Há despesa já enviada ou na fila de envio';
  end if;
  update public.fin_movimentacoes set categoria_id=p_categoria,
    origem_categoria=case when p_categoria is not distinct from categoria_id then origem_categoria else p_origem end,
    observacao=coalesce(p_observacao, observacao)
  -- O automático só preenche o que está vazio: nunca passa por cima da escolha de uma pessoa.
  where id=any(p_ids) and valor_centavos<0 and (p_origem='manual' or (categoria_id is null and origem_categoria is null));
  get diagnostics n = row_count;
  perform fin_privado.anotar('classificar', jsonb_build_object('ids',p_ids,'categoria',p_categoria,'origem',p_origem));
  return n;
end $$;

create function public.fin_salvar_categoria(p_id uuid, p_nome text, p_orientacao text, p_lancavel boolean, p_ativa boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid;
begin
  perform fin_privado.exigir();
  if p_id is null then
    insert into public.fin_categorias (nome,orientacao,lancavel,ativa) values (trim(p_nome),trim(p_orientacao),p_lancavel,p_ativa) returning id into v;
  else
    update public.fin_categorias set nome=trim(p_nome), orientacao=trim(p_orientacao), lancavel=p_lancavel, ativa=p_ativa,
      auvo_id=case when lower(nome)=lower(trim(p_nome)) then auvo_id end where id=p_id returning id into v;
    if v is null then raise exception 'Categoria não encontrada'; end if;
    if not p_ativa then delete from public.fin_regras where categoria_id=v; end if;
  end if;
  perform fin_privado.anotar('salvar_categoria', jsonb_build_object('id',v,'nome',p_nome,'ativa',p_ativa));
  return v;
end $$;

create function public.fin_criar_regra(p_modo text, p_padrao text, p_valor bigint, p_categoria uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid;
begin
  perform fin_privado.exigir();
  insert into public.fin_regras (modo,padrao,valor_centavos,categoria_id) values (p_modo,p_padrao,p_valor,p_categoria) returning id into v;
  perform fin_privado.anotar('criar_regra', jsonb_build_object('id',v,'modo',p_modo,'padrao',p_padrao,'valor',p_valor,'categoria',p_categoria));
  return v;
exception when unique_violation then raise exception 'Já existe uma regra igual. Exclua a antiga antes de trocar a categoria.';
end $$;

create function public.fin_excluir_regra(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare r public.fin_regras;
begin
  perform fin_privado.exigir();
  delete from public.fin_regras where id=p_id returning * into r;
  if r.id is not null then perform fin_privado.anotar('excluir_regra', to_jsonb(r)); end if;
end $$;

create function public.fin_vincular(p_movimentacao uuid, p_codigo bigint) returns void language plpgsql security definer set search_path='' as $$
begin
  perform fin_privado.exigir();
  if exists (select 1 from public.fin_envios where movimentacao_id=p_movimentacao and estado not in ('recusado','cancelado')) then
    raise exception 'Resolva primeiro o envio desta despesa';
  end if;
  update public.fin_movimentacoes m set auvo_codigo=p_codigo from public.fin_contas_auvo c
   where m.id=p_movimentacao and m.auvo_codigo is null and c.codigo=p_codigo
     and c.data_pagamento=m.data and c.pago_centavos=-m.valor_centavos;
  if not found then raise exception 'A conta não tem a mesma data e valor desta despesa'; end if;
  perform fin_privado.anotar('vincular', jsonb_build_object('movimentacao',p_movimentacao,'codigo',p_codigo));
exception when unique_violation then raise exception 'Esta conta do Auvo já está ligada a outra despesa';
end $$;

/* Coloca despesas na fila. p_total é o total que a pessoa viu na tela: se algo mudou, nada entra. */
create function public.fin_criar_envios(p_ids uuid[], p_total bigint) returns uuid language plpgsql security definer set search_path='' as $$
declare v_lote uuid := gen_random_uuid(); v_total bigint; v_n integer; v_problema text;
begin
  perform fin_privado.exigir();
  perform pg_catalog.pg_advisory_xact_lock(740011);
  if not (select a.envio_liberado and a.fornecedor_auvo_id is not null and a.conta_auvo_id is not null from public.fin_ajustes a) then
    raise exception 'O lançamento no Auvo ainda não foi liberado';
  end if;
  if not exists (select 1 from public.fin_sincronizacoes where fonte='auvo' and erro is null and ultimo_ok > now()-interval '90 minutes') then
    raise exception 'Atualize o Auvo antes de lançar: a última consulta é antiga ou falhou';
  end if;
  perform 1 from public.fin_movimentacoes where id=any(p_ids) for update;
  if exists (select 1 from public.fin_movimentacoes m, public.fin_sincronizacoes s where s.fonte='auvo' and m.id=any(p_ids)
      and (m.data between s.inicio and s.fim) is not true) then
    raise exception 'Atualize o Auvo antes de lançar: a última consulta não incluiu a data de todas as despesas';
  end if;
  select count(*), -coalesce(sum(valor_centavos),0) into v_n, v_total from public.fin_movimentacoes where id=any(p_ids);
  if v_n=0 or v_n<>(select count(distinct x) from unnest(p_ids) x) or v_total<>p_total then
    raise exception 'A seleção mudou. Confira de novo antes de lançar';
  end if;
  select format('%s de %s: %s', m.descricao, to_char(m.data,'DD/MM'), case
      when m.valor_centavos>=0 then 'é um crédito'
      when m.auvo_codigo is not null then 'já está no Auvo'
      when c.id is null or not c.lancavel or not c.ativa then 'categoria não pode ser lançada'
      when c.auvo_id is null then 'categoria sem correspondente no Auvo'
      when exists (select 1 from public.fin_envios e where e.movimentacao_id=m.id and e.estado not in ('recusado','cancelado')) then 'já foi enviada'
      else 'há conta com a mesma data e valor no Auvo' end)
    into v_problema
  from public.fin_movimentacoes m left join public.fin_categorias c on c.id=m.categoria_id
  where m.id=any(p_ids) and (m.valor_centavos>=0 or m.auvo_codigo is not null or c.id is null or not c.lancavel or not c.ativa or c.auvo_id is null
    or exists (select 1 from public.fin_envios e where e.movimentacao_id=m.id and e.estado not in ('recusado','cancelado'))
    or exists (select 1 from public.fin_contas_auvo a where a.data_pagamento=m.data and a.pago_centavos=-m.valor_centavos
         and not exists (select 1 from public.fin_movimentacoes o where o.auvo_codigo=a.codigo)))
  limit 1;
  if v_problema is not null then raise exception '%', v_problema; end if;
  insert into public.fin_envios (lote,movimentacao_id,criado_por) select v_lote, m.id, auth.uid() from public.fin_movimentacoes m where m.id=any(p_ids);
  perform fin_privado.anotar('criar_envios', jsonb_build_object('lote',v_lote,'quantidade',v_n,'total_centavos',v_total));
  return v_lote;
end $$;

create function public.fin_cancelar_fila() returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  perform fin_privado.exigir();
  update public.fin_envios set estado='cancelado', terminado_em=now() where estado='na_fila';
  get diagnostics n = row_count;
  perform fin_privado.anotar('cancelar_fila', jsonb_build_object('quantidade',n));
  return n;
end $$;

/* Decisão humana sobre envio incerto. Com código: a conta existe. Sem código: declara que não existe e libera. */
create function public.fin_resolver_incerto(p_envio uuid, p_codigo bigint, p_justificativa text) returns void language plpgsql security definer set search_path='' as $$
declare e public.fin_envios; m public.fin_movimentacoes;
begin
  perform fin_privado.exigir();
  if length(trim(coalesce(p_justificativa,'')))<5 then raise exception 'Escreva como foi conferido'; end if;
  select * into e from public.fin_envios where id=p_envio and estado='incerto' for update;
  if e.id is null then raise exception 'Este envio não está mais incerto'; end if;
  select * into m from public.fin_movimentacoes where id=e.movimentacao_id for update;
  -- Só vale uma consulta ao Auvo feita depois da tentativa.
  if not exists (select 1 from public.fin_sincronizacoes where fonte='auvo' and erro is null
      and ultimo_ok > greatest(e.terminado_em, now()-interval '90 minutes') and m.data between inicio and fim) then
    raise exception 'Atualize o Auvo antes de resolver este envio';
  end if;
  if p_codigo is not null then
    if not exists (select 1 from public.fin_contas_auvo where codigo=p_codigo and data_pagamento=m.data and pago_centavos=-m.valor_centavos) then
      raise exception 'A conta não tem a mesma data e valor desta despesa';
    end if;
    update public.fin_movimentacoes set auvo_codigo=p_codigo where id=m.id;
    update public.fin_envios set estado='confirmado', auvo_codigo=p_codigo, terminado_em=now() where id=e.id;
  else
    if exists (select 1 from public.fin_contas_auvo a where a.data_pagamento=m.data and a.pago_centavos=-m.valor_centavos
        and not exists (select 1 from public.fin_movimentacoes o where o.auvo_codigo=a.codigo)) then
      raise exception 'Há conta no Auvo com a mesma data e valor. Confira o código dela';
    end if;
    update public.fin_envios set estado='recusado', erro='Conferido: não existe no Auvo', terminado_em=now() where id=e.id;
  end if;
  perform fin_privado.anotar('resolver_incerto', jsonb_build_object('envio',p_envio,'codigo',p_codigo,'justificativa',p_justificativa));
exception when unique_violation then raise exception 'Esta conta do Auvo já está ligada a outra despesa';
end $$;

create function public.fin_liberar_envio(p_liberado boolean) returns void language plpgsql security definer set search_path='' as $$
begin
  perform fin_privado.exigir();
  update public.fin_ajustes set envio_liberado=p_liberado where unico;
  perform fin_privado.anotar('liberar_envio', jsonb_build_object('liberado',p_liberado));
end $$;

create function public.fin_tenho_acesso() returns boolean language sql stable security definer set search_path='' as $$ select fin_privado.autorizado() $$;

-- ---------- Funções do servidor ----------
/* Importação que pode ser repetida à vontade. Sem ID do banco, conta quantas iguais já existem. */
create function fin_privado.importar(p_itens jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare i record; v_novas integer := 0; v_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(740012);
  for i in
    select x.*, row_number() over (partition by x.data,x.descricao,x.valor_centavos order by x.id_inter) as vez
    from jsonb_to_recordset(p_itens) x(id_inter text, data date, descricao text, valor_centavos bigint, categoria_id uuid)
  loop
    if i.id_inter is not null then
      if exists (select 1 from public.fin_movimentacoes m where m.id_inter=i.id_inter and m.data=i.data and m.valor_centavos=i.valor_centavos) then continue; end if;
      -- Já veio antes por arquivo, sem ID: completa em vez de duplicar.
      select id into v_id from public.fin_movimentacoes m where m.id_inter is null and m.data=i.data and m.valor_centavos=i.valor_centavos
        and m.descricao=i.descricao order by m.importado_em limit 1;
      if v_id is not null then update public.fin_movimentacoes set id_inter=i.id_inter where id=v_id; continue; end if;
    elsif (select count(*) from public.fin_movimentacoes m where m.data=i.data and m.descricao=i.descricao and m.valor_centavos=i.valor_centavos) >= i.vez then
      continue;
    end if;
    insert into public.fin_movimentacoes (id_inter,data,descricao,valor_centavos,categoria_id,origem_categoria)
    values (i.id_inter,i.data,i.descricao,i.valor_centavos,i.categoria_id,case when i.categoria_id is not null then 'regra' end);
    v_novas := v_novas+1;
  end loop;
  perform fin_privado.anotar('importar', jsonb_build_object('recebidas',jsonb_array_length(p_itens),'novas',v_novas));
  return v_novas;
end $$;
create function public.fin_importar_arquivo(p_itens jsonb) returns integer language plpgsql security definer set search_path='' as $$
begin perform fin_privado.exigir(); return fin_privado.importar(p_itens); end $$;
create function public.fin_srv_importar(p_itens jsonb) returns integer language sql security definer set search_path='' as $$ select fin_privado.importar(p_itens) $$;

create function public.fin_srv_sincronizacao(p_fonte text, p_ok boolean, p_quantidade integer, p_erro text, p_inicio date, p_fim date) returns void language sql security definer set search_path='' as $$
  update public.fin_sincronizacoes set ultima_tentativa=clock_timestamp(), erro=case when p_ok then null else left(p_erro,300) end,
    ultimo_ok=case when p_ok then clock_timestamp() else ultimo_ok end, quantidade=case when p_ok then p_quantidade else quantidade end,
    inicio=case when p_ok then p_inicio else inicio end, fim=case when p_ok then p_fim else fim end
  where fonte=p_fonte
$$;

/* Recebe a consulta COMPLETA de um período. O que sumiu do Auvo nesse período sai da comparação. */
create function public.fin_srv_contas_auvo(p_inicio date, p_fim date, p_contas jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare v_agora timestamptz := clock_timestamp(); v_n integer;
begin
  insert into public.fin_contas_auvo (codigo,descricao,pago_centavos,data_pagamento,categoria_auvo,visto_em)
  select codigo,coalesce(descricao,''),pago_centavos,data_pagamento,categoria_auvo,v_agora
  from jsonb_to_recordset(p_contas) x(codigo bigint, descricao text, pago_centavos bigint, data_pagamento date, categoria_auvo uuid)
  on conflict (codigo) do update set descricao=excluded.descricao,pago_centavos=excluded.pago_centavos,data_pagamento=excluded.data_pagamento,categoria_auvo=excluded.categoria_auvo,visto_em=excluded.visto_em;
  delete from public.fin_contas_auvo a where a.data_pagamento between p_inicio and p_fim and a.visto_em<v_agora
    and not exists (select 1 from public.fin_movimentacoes m where m.auvo_codigo=a.codigo);
  -- Envio incerto com uma única conta nova igual, e uma única despesa igual: confirmado sem reenviar.
  with candidatas as (
    select e.id as envio, e.movimentacao_id, a.codigo,
      count(*) over (partition by e.id) as por_envio, count(*) over (partition by a.codigo) as por_conta
    from public.fin_envios e join public.fin_movimentacoes m on m.id=e.movimentacao_id
    join public.fin_contas_auvo a on a.data_pagamento=m.data and a.pago_centavos=-m.valor_centavos and a.primeira_vez_em>e.iniciado_em
    where e.estado='incerto' and e.auvo_codigo is null
      and not exists (select 1 from public.fin_movimentacoes o where o.auvo_codigo=a.codigo)
      and not exists (select 1 from public.fin_movimentacoes o where o.id<>m.id and o.data=m.data and o.valor_centavos=m.valor_centavos and o.auvo_codigo is null)
  ), certas as (select * from candidatas where por_envio=1 and por_conta=1),
  mov as (update public.fin_movimentacoes m set auvo_codigo=c.codigo from certas c where m.id=c.movimentacao_id returning m.id)
  update public.fin_envios e set estado='confirmado', auvo_codigo=c.codigo, erro=null, terminado_em=now() from certas c where e.id=c.envio;
  get diagnostics v_n = row_count;
  if v_n>0 then perform fin_privado.anotar('confirmar_incertos', jsonb_build_object('quantidade',v_n)); end if;
  return v_n;
end $$;

/* Liga categorias pelo nome e guarda fornecedor e conta bancária. */
create function public.fin_srv_cadastros_auvo(p_categorias jsonb, p_fornecedor uuid, p_conta uuid) returns void language plpgsql security definer set search_path='' as $$
begin
  update public.fin_categorias c set auvo_id=(
    select x.id from jsonb_to_recordset(p_categorias) x(id uuid, nome text) where lower(trim(x.nome))=lower(c.nome)
    group by lower(trim(x.nome)), x.id having (select count(*) from jsonb_to_recordset(p_categorias) y(id uuid, nome text) where lower(trim(y.nome))=lower(c.nome))=1)
  where c.id is not null; -- o Supabase recusa UPDATE sem WHERE
  update public.fin_ajustes set fornecedor_auvo_id=p_fornecedor, conta_auvo_id=p_conta where unico;
end $$;

/* Reserva UM envio. A marca "enviando" fica gravada antes de qualquer chamada ao Auvo. */
create function public.fin_srv_reservar_envio() returns table (envio uuid, descricao text, data date, valor_centavos bigint, observacao text,
  categoria_auvo uuid, fornecedor_auvo uuid, conta_auvo uuid) language plpgsql security definer set search_path='' as $$
declare v uuid;
begin
  -- Ficou "enviando" por tempo demais: o servidor caiu no meio. Não dá para saber, então é incerto.
  update public.fin_envios set estado='incerto', erro='Interrompido durante o envio', terminado_em=now() where estado='enviando' and iniciado_em<now()-interval '3 minutes';
  if not (select envio_liberado from public.fin_ajustes) then return; end if;
  update public.fin_envios e set estado='enviando', iniciado_em=clock_timestamp()
   where e.id=(select f.id from public.fin_envios f where f.estado='na_fila' order by f.criado_em, f.id for update skip locked limit 1) returning e.id into v;
  return query select v, m.descricao, m.data, -m.valor_centavos, m.observacao, c.auvo_id, a.fornecedor_auvo_id, a.conta_auvo_id
    from public.fin_envios e join public.fin_movimentacoes m on m.id=e.movimentacao_id join public.fin_categorias c on c.id=m.categoria_id cross join public.fin_ajustes a where e.id=v;
end $$;

create function public.fin_srv_concluir_envio(p_envio uuid, p_estado text, p_codigo bigint, p_erro text) returns void language plpgsql security definer set search_path='' as $$
declare e public.fin_envios;
begin
  if p_estado not in ('confirmado','incerto','recusado') or (p_estado='confirmado' and p_codigo is null) then raise exception 'Estado inválido'; end if;
  -- Aceita também "incerto": a resposta pode chegar depois do prazo.
  update public.fin_envios set estado=p_estado, auvo_codigo=case when p_estado='confirmado' then p_codigo end, erro=left(p_erro,300), terminado_em=clock_timestamp()
   where id=p_envio and estado in ('enviando','incerto') returning * into e;
  if e.id is null then raise exception 'Envio não está em andamento'; end if;
  if p_estado='confirmado' then
    update public.fin_movimentacoes set auvo_codigo=p_codigo where id=e.movimentacao_id;
    insert into public.fin_contas_auvo (codigo,descricao,pago_centavos,data_pagamento)
      select p_codigo,m.descricao,-m.valor_centavos,m.data from public.fin_movimentacoes m where m.id=e.movimentacao_id on conflict (codigo) do nothing;
  end if;
  insert into public.fin_eventos (quem,acao,detalhe) values (e.criado_por,'envio_'||p_estado,jsonb_build_object('envio',p_envio,'codigo',p_codigo,'erro',p_erro));
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as nome, p.proname from pg_proc p where p.pronamespace='public'::regnamespace
    and p.proname in ('fin_classificar','fin_salvar_categoria','fin_criar_regra','fin_excluir_regra','fin_vincular','fin_criar_envios','fin_cancelar_fila','fin_resolver_incerto','fin_liberar_envio','fin_tenho_acesso','fin_importar_arquivo')
     or (p.pronamespace='public'::regnamespace and p.proname like 'fin\_srv\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.nome);
    execute format('grant execute on function %s to %s', f.nome, case when f.proname like 'fin\_srv\_%' then 'service_role' else 'authenticated' end);
  end loop;
end $$;

-- Precisa ficar depois de todas as funções: o Postgres libera cada função nova para todos.
revoke all on all functions in schema fin_privado from public, anon, authenticated;
grant execute on function fin_privado.autorizado() to authenticated;

insert into public.fin_categorias (nome, orientacao, lancavel) values
 ('Administrativo','Despesas de funcionamento da empresa: aluguel do galpão, água, energia, internet, serviços administrativos e materiais de limpeza.',true),
 ('Alimentação','Café, almoço e jantar das equipes; alimentos e estoque da despensa do escritório.',true),
 ('Benefícios / saúde','Plano de saúde, assistência médica e benefícios concedidos à equipe.',true),
 ('Combustível','Gasolina, etanol, diesel e outros abastecimentos da frota.',true),
 ('Impostos e tributos','DAS do Simples Nacional, DARF, tributos e recolhimentos fiscais.',true),
 ('Materiais e peças','Peças de reposição, materiais elétricos e mecânicos e consumíveis de serviços.',true),
 ('Outros','Despesas eventuais sem categoria específica; revisar a natureza antes de lançar.',true),
 ('Pedágio / mobilidade','Pedágios, tags de pedágio e despesas de mobilidade ligadas ao trabalho.',true),
 ('Tarifas bancárias','Tarifas e despesas cobradas pelas instituições financeiras.',true),
 ('Taxas profissionais','CREA, anuidades e taxas de conselhos ou registros profissionais.',true),
 ('Treinamento e capacitação','Cursos, treinamentos, certificações e materiais de capacitação.',true),
 ('Veículos','Locação, financiamento, parcelas e despesas de veículos, exceto abastecimento e pedágios.',true),
 ('Cartão de Credito','',true),
 ('Equipamentos e ferramentas','',true),
 ('Folha de Pagamento','',true),
 ('Investimentos/Fundos','',true),
 ('Retirada Sócios','',true),
 ('Serviços Terceirizados','',true),
 ('Empréstimo concedido','Não é despesa operacional. Não vai para o Contas a Pagar.',false);

-- ---------- Rotinas automáticas ----------
/* Continua a fila com a tela fechada. Só chama o servidor quando há o que enviar. */
create function fin_privado.processar_fila() returns void language plpgsql security definer set search_path='' as $$
begin
  if exists (select 1 from public.fin_envios where estado='enviando')
     or ((select envio_liberado from public.fin_ajustes) and exists (select 1 from public.fin_envios where estado='na_fila')) then
    perform pcm_private.auvo_call('financeiro', '{"acao":"processar"}'::jsonb, '');
  end if;
end $$;
create function fin_privado.consultar() returns void language plpgsql security definer set search_path='' as $$
begin perform pcm_private.auvo_call('financeiro', '{"acao":"rotina"}'::jsonb, ''); end $$;
revoke all on function fin_privado.processar_fila(), fin_privado.consultar() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname='pg_cron') then
    perform cron.schedule('fin-processar', '*/5 * * * *', 'select fin_privado.processar_fila()');
    perform cron.schedule('fin-consultar', '0 10 * * *', 'select fin_privado.consultar()'); -- 7h em Brasília
  end if;
end $$;

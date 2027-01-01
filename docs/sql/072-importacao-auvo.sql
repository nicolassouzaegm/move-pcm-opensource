-- 072: importação repetível do financeiro do Auvo para o livro de contas (só leitura no Auvo).
-- Aditiva: duas tabelas e uma função do servidor; não altera tabela nem função existente, não paga, não emite e não grava no Auvo.
-- Retorno: 072-importacao-auvo-retorno.sql. Ensaiada em tests/importacao-auvo-banco.test.mjs.
create table public.fin_auvo_titulos (
  origem_chave text primary key check (origem_chave ~ '^(pagar|receber):[0-9]+$'),
  titulo_id bigint not null unique references public.fin_titulos(id),
  -- Versão do título logo depois da importação: se mudou, alguém mexeu no PCM e o Auvo não sobrescreve.
  versao_importada integer not null,
  dado jsonb not null,
  detalhe jsonb not null default '{}',
  importado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create table public.fin_auvo_importacoes (
  id bigint generated always as identity primary key,
  quem uuid not null references public.profiles(id),
  relatorio jsonb not null,
  criado_em timestamptz not null default now()
);
alter table public.fin_auvo_titulos enable row level security;
alter table public.fin_auvo_importacoes enable row level security;
revoke all on public.fin_auvo_titulos, public.fin_auvo_importacoes from anon, authenticated;
grant select on public.fin_auvo_titulos, public.fin_auvo_importacoes to authenticated;
grant select, insert, update on public.fin_auvo_titulos, public.fin_auvo_importacoes to service_role;
create policy leitura on public.fin_auvo_titulos for select to authenticated using ((select fin_privado.autorizado()));
create policy leitura on public.fin_auvo_importacoes for select to authenticated using ((select fin_privado.autorizado()));

-- p_itens: lista montada por dominio/importacaoAuvo.ts. p_simular não grava nada.
create function public.fin_srv_importar_auvo(p_itens jsonb, p_quem uuid, p_simular boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  i jsonb; m public.fin_auvo_titulos; t public.fin_titulos; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_cliente uuid; v_forn uuid; v_cat uuid; v_mov uuid; v_id bigint; v_doc text; v_nome text; chave text; v_tipo text;
  total bigint; pago bigint; juros bigint; desconto bigint; venc date;
  novos int := 0; iguais int := 0; atualizados int := 0; duplicidades int := 0; fornecedores_novos int := 0;
  divergencias jsonb := '[]'; ausentes jsonb; auvo jsonb; pcm jsonb; rel jsonb; mudou boolean;
begin
  if not exists (select 1 from public.profiles where id = p_quem and active and role = 'admin') then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then raise exception 'Lista inválida'; end if;
  perform pg_catalog.pg_advisory_xact_lock(740061);
  for i in select value from jsonb_array_elements(p_itens) loop
    chave := i->>'chave'; v_tipo := i->>'tipo'; total := (i->>'valor_centavos')::bigint; venc := (i->>'vencimento')::date;
    pago := coalesce((i->>'pago_centavos')::bigint, 0);
    juros := greatest(pago - total, 0);
    desconto := case when (i->>'quitado')::boolean then greatest(total - pago, 0) else 0 end;
    m := null; t := null; v_cliente := null; v_forn := null;
    select * into m from public.fin_auvo_titulos where origem_chave = chave;
    if m.origem_chave is not null then
      select * into t from public.fin_titulos where id = m.titulo_id for update;
      if m.dado = i->'dado' then
        iguais := iguais + 1;
        if not p_simular and m.detalhe is distinct from coalesce(i->'detalhe', '{}') then update public.fin_auvo_titulos set detalhe = coalesce(i->'detalhe', '{}'), atualizado_em = now() where origem_chave = chave; end if;
        continue;
      end if;
      if t.versao <> m.versao_importada or t.cancelado_em is not null then
        divergencias := divergencias || jsonb_build_object('chave', chave, 'motivo', 'Mudou no Auvo, mas o título já foi alterado no PCM: conferir', 'valor_centavos', total, 'descricao', i->>'descricao');
        continue;
      end if;
    end if;

    if v_tipo = 'receber' or coalesce(i->>'auvo_cliente', '') <> '' then
      select id into v_cliente from public.clients where auvo_id = i->>'auvo_cliente';
      if v_cliente is null then
        divergencias := divergencias || jsonb_build_object('chave', chave, 'motivo', 'Cliente do Auvo sem cadastro vinculado no PCM', 'valor_centavos', total, 'descricao', i->>'descricao');
        continue;
      end if;
    else
      v_nome := coalesce(nullif(left(trim(i->>'fornecedor_nome'), 160), ''), 'Fornecedor do Auvo');
      v_doc := regexp_replace(upper(coalesce(i->>'fornecedor_documento', '')), '[^0-9A-Z]', '', 'g');
      if v_doc <> '' and not fin_privado.documento_valido(v_doc) then v_doc := ''; end if;
      select id into v_forn from public.fin_fornecedores where (v_doc <> '' and documento = v_doc) or lower(trim(nome)) = lower(v_nome) order by (documento = v_doc) desc, criado_em limit 1;
      if v_forn is null and not p_simular then
        insert into public.fin_fornecedores (nome, documento, observacao, criado_por) values (v_nome, v_doc, 'Importado do Auvo', p_quem) returning id into v_forn;
        fornecedores_novos := fornecedores_novos + 1;
      end if;
    end if;
    select id into v_cat from public.fin_categorias where auvo_id::text = i->>'categoria_auvo' limit 1;

    if m.origem_chave is null then
      -- Lançado à mão no PCM com a mesma pessoa, valor e vencimento: não duplica, pede conferência.
      if exists (select 1 from public.fin_titulos x where x.origem <> 'auvo' and x.cancelado_em is null and x.tipo = v_tipo and x.valor_centavos = total and x.vencimento = venc
          and x.cliente_id is not distinct from v_cliente and x.fornecedor_id is not distinct from v_forn) then
        duplicidades := duplicidades + 1;
        divergencias := divergencias || jsonb_build_object('chave', chave, 'motivo', 'Possível duplicidade com título lançado no PCM: não importado', 'valor_centavos', total, 'descricao', i->>'descricao');
        continue;
      end if;
      novos := novos + 1;
      if p_simular then continue; end if;
      insert into public.fin_titulos (tipo, cliente_id, fornecedor_id, descricao, categoria_id, valor_centavos, emissao, competencia, vencimento, forma, observacao, origem, origem_chave, criado_por)
      values (v_tipo, v_cliente, v_forn, i->>'descricao', v_cat, total, (i->>'emissao')::date, date_trunc('month', (i->>'competencia')::date)::date, venc, coalesce(i->>'forma', ''), coalesce(i->>'observacao', ''), 'auvo', chave, p_quem)
      returning id into v_id;
    else
      atualizados := atualizados + 1;
      if p_simular then continue; end if;
      v_id := t.id;
      update public.fin_titulos set cliente_id = v_cliente, fornecedor_id = v_forn, descricao = i->>'descricao', categoria_id = coalesce(v_cat, categoria_id), valor_centavos = total,
        emissao = (i->>'emissao')::date, competencia = date_trunc('month', (i->>'competencia')::date)::date, vencimento = venc, forma = coalesce(i->>'forma', ''),
        observacao = coalesce(i->>'observacao', ''), versao = versao + 1, alterado_em = now() where id = v_id;
    end if;

    -- A baixa vinda do Auvo: se mudou, a anterior é estornada (nada é apagado).
    mudou := not exists (select 1 from public.fin_baixas b where b.titulo_id = v_id and b.estornado_em is null and b.data = (i->>'data_pagamento')::date
        and b.valor_centavos = pago and b.juros_centavos = juros and b.desconto_centavos = desconto);
    if pago = 0 or mudou then
      update public.fin_baixas set estornado_em = now(), estornado_por = p_quem, estornado_motivo = 'Atualização da importação do Auvo' where titulo_id = v_id and estornado_em is null;
    end if;
    if pago > 0 and mudou then
      v_mov := null;
      -- Despesa que o próprio PCM enviou: liga à saída do extrato, para contar uma vez só.
      if v_tipo = 'pagar' then
        select e.movimentacao_id into v_mov from public.fin_envios e where e.estado = 'confirmado' and e.auvo_codigo = split_part(chave, ':', 2)::bigint limit 1;
      end if;
      insert into public.fin_baixas (grupo, titulo_id, data, valor_centavos, juros_centavos, desconto_centavos, movimentacao_id, observacao, criado_por)
      values (gen_random_uuid(), v_id, (i->>'data_pagamento')::date, pago, juros, desconto, v_mov, 'Importada do Auvo', p_quem);
    end if;
    insert into public.fin_auvo_titulos (origem_chave, titulo_id, versao_importada, dado, detalhe)
    select chave, v_id, versao, i->'dado', coalesce(i->'detalhe', '{}') from public.fin_titulos where id = v_id
    on conflict (origem_chave) do update set versao_importada = excluded.versao_importada, dado = excluded.dado, detalhe = excluded.detalhe, atualizado_em = now();
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('chave', a.origem_chave, 'motivo', 'Importado antes e não veio mais do Auvo: conferir')), '[]') into ausentes
    from public.fin_auvo_titulos a where not exists (select 1 from jsonb_array_elements(p_itens) x where x->>'chave' = a.origem_chave);
  divergencias := divergencias || ausentes;

  -- Totais por situação, com a mesma regra dos dois lados.
  with a as (
    select x->>'tipo' tipo, (x->>'valor_centavos')::bigint v,
      case when (x->>'quitado')::boolean or coalesce((x->>'pago_centavos')::bigint, 0) >= (x->>'valor_centavos')::bigint then 'pago'
        when coalesce((x->>'pago_centavos')::bigint, 0) > 0 then 'pago_em_parte' when (x->>'vencimento')::date < hoje then 'vencido'
        when (x->>'vencimento')::date = hoje then 'vence_hoje' else 'em_aberto' end s
    from jsonb_array_elements(p_itens) x)
  select coalesce(jsonb_object_agg(tipo || ':' || s, jsonb_build_object('quantidade', n, 'valor_centavos', soma)), '{}') into auvo
    from (select tipo, s, count(*) n, sum(v)::bigint soma from a group by 1, 2) g;
  select coalesce(jsonb_object_agg(tipo || ':' || situacao, jsonb_build_object('quantidade', n, 'valor_centavos', soma)), '{}') into pcm
    from (select s.tipo, s.situacao, count(*) n, sum(s.valor_centavos)::bigint soma from public.fin_titulos_situacao s
      join public.fin_auvo_titulos a on a.titulo_id = s.id where s.cancelado_em is null group by 1, 2) g;

  rel := jsonb_build_object('simulacao', p_simular, 'encontrados', jsonb_array_length(p_itens), 'novos', novos, 'ja_existentes', iguais,
    'atualizados', atualizados, 'duplicidades_evitadas', duplicidades + iguais, 'fornecedores_criados', fornecedores_novos, 'divergencias', divergencias, 'auvo', auvo, 'pcm', pcm);
  if not p_simular then
    insert into public.fin_auvo_importacoes (quem, relatorio) values (p_quem, rel);
    insert into public.fin_eventos (quem, acao, detalhe) values (p_quem, 'auvo_importar', rel - 'auvo' - 'pcm' - 'divergencias');
  end if;
  return rel;
end $$;
revoke all on function public.fin_srv_importar_auvo(jsonb, uuid, boolean) from public, anon, authenticated;
grant execute on function public.fin_srv_importar_auvo(jsonb, uuid, boolean) to service_role;

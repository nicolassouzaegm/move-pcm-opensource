-- 1a: livro de contas próprio: fornecedores, títulos a pagar e a receber, baixas e estornos.
-- Aditiva: três tabelas, uma visão e funções; não altera tabela existente, não paga, não emite e não fala com o Auvo nem com o banco.
-- Só gestor ativo lê; a gravação passa pelas funções. Nada é apagado: cancela ou estorna, com motivo.
-- Retorno: 061-livro-de-contas-retorno.sql. Ensaiada em tests/livro-contas-banco.test.mjs.
create table public.fin_fornecedores (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 160),
  documento text not null default '' check (documento = '' or documento ~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$'),
  email text not null default '' check (length(email) <= 160),
  telefone text not null default '' check (length(telefone) <= 40),
  observacao text not null default '' check (length(observacao) <= 600),
  ativo boolean not null default true,
  criado_por uuid not null references public.profiles(id),
  criado_em timestamptz not null default now()
);
create unique index fin_fornecedores_documento on public.fin_fornecedores (documento) where documento <> '';

create table public.fin_titulos (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('pagar', 'receber')),
  -- A pessoa é um cliente ou um fornecedor, nunca os dois.
  cliente_id uuid references public.clients(id),
  fornecedor_id uuid references public.fin_fornecedores(id),
  descricao text not null check (length(trim(descricao)) between 1 and 200),
  categoria_id uuid references public.fin_categorias(id),
  valor_centavos bigint not null check (valor_centavos between 1 and 99999999999),
  emissao date not null,
  competencia date not null check (extract(day from competencia) = 1),
  vencimento date not null,
  forma text not null default '' check (forma in ('', 'pix', 'boleto', 'transferencia', 'cartao', 'dinheiro', 'debito', 'outra')),
  codigo_barras text not null default '' check (codigo_barras = '' or codigo_barras ~ '^[0-9]{44}$'),
  -- Centro de custo: no máximo um.
  custo_cliente_id uuid references public.clients(id),
  custo_contrato_id uuid references public.contracts(id),
  custo_equipamento_id uuid references public.equipment(id),
  -- Excluir um atendimento continua possível, como hoje.
  custo_visita_id uuid references public.visits(id) on delete set null,
  observacao text not null default '' check (length(observacao) <= 600),
  previsto boolean not null default false,
  -- De onde veio e o código de lá: impede importar ou gerar duas vezes.
  origem text not null default 'manual' check (origem in ('manual', 'radar', 'repeticao', 'faturamento', 'proposta', 'auvo')),
  origem_chave text not null default '' check (length(origem_chave) <= 200),
  cancelado_em timestamptz,
  cancelado_por uuid references public.profiles(id),
  cancelado_motivo text,
  versao integer not null default 1,
  criado_por uuid not null references public.profiles(id),
  criado_em timestamptz not null default now(),
  alterado_em timestamptz not null default now(),
  constraint fin_titulos_pessoa check (num_nonnulls(cliente_id, fornecedor_id) = 1),
  constraint fin_titulos_custo check (num_nonnulls(custo_cliente_id, custo_contrato_id, custo_equipamento_id, custo_visita_id) <= 1),
  constraint fin_titulos_cancelado check ((cancelado_em is null) = (cancelado_motivo is null) and (cancelado_em is null) = (cancelado_por is null))
);
create unique index fin_titulos_origem on public.fin_titulos (origem, origem_chave) where origem_chave <> '' and cancelado_em is null;
create unique index fin_titulos_codigo on public.fin_titulos (codigo_barras) where codigo_barras <> '' and cancelado_em is null;
create index fin_titulos_vencimento on public.fin_titulos (tipo, vencimento);
create index fin_titulos_cliente on public.fin_titulos (cliente_id);
create index fin_titulos_fornecedor on public.fin_titulos (fornecedor_id);
create index fin_titulos_visita on public.fin_titulos (custo_visita_id);

create table public.fin_baixas (
  id bigint generated always as identity primary key,
  -- As baixas feitas juntas (um Pix que paga vários títulos) têm o mesmo grupo.
  grupo uuid not null,
  titulo_id bigint not null references public.fin_titulos(id),
  data date not null,
  -- valor_centavos é o dinheiro que passou pela conta, já com juros e multa e sem o desconto e a retenção.
  valor_centavos bigint not null check (valor_centavos >= 0),
  juros_centavos bigint not null default 0 check (juros_centavos >= 0),
  multa_centavos bigint not null default 0 check (multa_centavos >= 0),
  desconto_centavos bigint not null default 0 check (desconto_centavos >= 0),
  retencao_centavos bigint not null default 0 check (retencao_centavos >= 0),
  -- Quanto a baixa diminui do saldo do título.
  abatido_centavos bigint not null generated always as (valor_centavos - juros_centavos - multa_centavos + desconto_centavos + retencao_centavos) stored,
  movimentacao_id uuid references public.fin_movimentacoes(id),
  observacao text not null default '' check (length(observacao) <= 300),
  estornado_em timestamptz,
  estornado_por uuid references public.profiles(id),
  estornado_motivo text,
  criado_por uuid not null references public.profiles(id),
  criado_em timestamptz not null default now(),
  constraint fin_baixas_abatido check (valor_centavos >= juros_centavos + multa_centavos and valor_centavos - juros_centavos - multa_centavos + desconto_centavos + retencao_centavos > 0),
  constraint fin_baixas_estorno check ((estornado_em is null) = (estornado_motivo is null) and (estornado_em is null) = (estornado_por is null))
);
create index fin_baixas_titulo on public.fin_baixas (titulo_id);
create index fin_baixas_movimentacao on public.fin_baixas (movimentacao_id);

alter table public.fin_fornecedores enable row level security;
alter table public.fin_titulos enable row level security;
alter table public.fin_baixas enable row level security;
revoke all on public.fin_fornecedores, public.fin_titulos, public.fin_baixas from anon, authenticated;
grant select on public.fin_fornecedores, public.fin_titulos, public.fin_baixas to authenticated;
create policy leitura on public.fin_fornecedores for select to authenticated using ((select fin_privado.autorizado()));
create policy leitura on public.fin_titulos for select to authenticated using ((select fin_privado.autorizado()));
create policy leitura on public.fin_baixas for select to authenticated using ((select fin_privado.autorizado()));
create trigger fin_titulos_sem_apagar before delete on public.fin_titulos for each row execute function fin_privado.so_acrescenta();
create trigger fin_titulos_sem_limpeza before truncate on public.fin_titulos for each statement execute function fin_privado.so_acrescenta();
create trigger fin_baixas_sem_apagar before delete on public.fin_baixas for each row execute function fin_privado.so_acrescenta();
create trigger fin_baixas_sem_limpeza before truncate on public.fin_baixas for each statement execute function fin_privado.so_acrescenta();

-- A situação é calculada. Quem consulta passa pelas regras de acesso das tabelas (security_invoker).
create view public.fin_titulos_situacao with (security_invoker = true) as
select t.*, coalesce(c.name, f.nome) as pessoa,
  b.abatido as abatido_centavos, b.dinheiro as dinheiro_centavos,
  case when t.cancelado_em is null then t.valor_centavos - b.abatido else 0 end as saldo_centavos,
  case when t.cancelado_em is not null then 'cancelado'
    when b.abatido >= t.valor_centavos then 'pago'
    when t.previsto then 'previsto'
    when b.abatido > 0 then 'pago_em_parte'
    when t.vencimento < h.hoje then 'vencido'
    when t.vencimento = h.hoje then 'vence_hoje'
    else 'em_aberto' end as situacao,
  -- Título pago em parte também atrasa; o previsto ainda não é dívida.
  case when t.cancelado_em is null and not t.previsto and b.abatido < t.valor_centavos then greatest(h.hoje - t.vencimento, 0) else 0 end as dias_atraso
from public.fin_titulos t
cross join (select (now() at time zone 'America/Sao_Paulo')::date as hoje) h
left join public.clients c on c.id = t.cliente_id
left join public.fin_fornecedores f on f.id = t.fornecedor_id
cross join lateral (select coalesce(sum(x.abatido_centavos), 0)::bigint as abatido, coalesce(sum(x.valor_centavos), 0)::bigint as dinheiro
  from public.fin_baixas x where x.titulo_id = t.id and x.estornado_em is null) b;
revoke all on public.fin_titulos_situacao from anon, authenticated;
grant select on public.fin_titulos_situacao to authenticated;

-- Mesma conta de documentoValido (dominio/boleto.ts); o CNPJ novo também tem letras.
create function fin_privado.documento_valido(p text) returns boolean language plpgsql immutable set search_path = '' as $$
declare corpo text; soma integer; dv text := ''; dist integer; cpf boolean := p ~ '^[0-9]{11}$';
begin
  if p is null or p ~ '^(.)\1+$' or not (cpf or p ~ '^[0-9A-Z]{12}[0-9]{2}$') then return false; end if;
  corpo := left(p, -2);
  for volta in 1..2 loop
    soma := 0;
    for i in 1..length(corpo) loop
      dist := length(corpo) - i;
      soma := soma + (ascii(substr(corpo, i, 1)) - 48) * (case when cpf then dist else dist % 8 end + 2);
    end loop;
    dv := dv || case when soma % 11 < 2 then 0 else 11 - soma % 11 end;
    corpo := left(p, -2) || dv;
  end loop;
  return right(p, 2) = dv;
end $$;
revoke all on function fin_privado.documento_valido(text) from public, anon, authenticated;

create function public.fin_fornecedor_guardar(p_id uuid, p_dados jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; quem text := trim(coalesce(p_dados->>'nome', '')); antes jsonb;
  doc text := regexp_replace(upper(coalesce(p_dados->>'documento', '')), '[^0-9A-Z]', '', 'g');
begin
  perform fin_privado.exigir();
  perform pg_catalog.pg_advisory_xact_lock(740061);
  if quem = '' then raise exception 'Informe o nome do fornecedor'; end if;
  if doc <> '' and not fin_privado.documento_valido(doc) then raise exception 'O CPF ou CNPJ não é válido'; end if;
  if doc <> '' and exists (select 1 from public.fin_fornecedores where documento = doc and id is distinct from p_id) then raise exception 'Já existe um fornecedor com este CPF ou CNPJ'; end if;
  if not coalesce((p_dados->>'confirmar_repetido')::boolean, false) and exists (select 1 from public.fin_fornecedores where lower(trim(nome)) = lower(quem) and id is distinct from p_id)
    then raise exception 'Já existe um fornecedor com este nome. Confirme se é outro'; end if;
  if p_id is null then
    insert into public.fin_fornecedores (nome, documento, email, telefone, observacao, criado_por)
    values (quem, doc, trim(coalesce(p_dados->>'email', '')), trim(coalesce(p_dados->>'telefone', '')), trim(coalesce(p_dados->>'observacao', '')), (select auth.uid())) returning id into v;
  else
    select to_jsonb(f) into antes from public.fin_fornecedores f where id = p_id for update;
    if antes is null then raise exception 'Fornecedor não encontrado'; end if;
    update public.fin_fornecedores set nome = quem, documento = doc, email = trim(coalesce(p_dados->>'email', '')), telefone = trim(coalesce(p_dados->>'telefone', '')),
      observacao = trim(coalesce(p_dados->>'observacao', '')), ativo = coalesce((p_dados->>'ativo')::boolean, ativo) where id = p_id returning id into v;
  end if;
  perform fin_privado.anotar('fornecedor_guardar', jsonb_build_object('id', v, 'antes', antes));
  return v;
end $$;

-- Cria (p_id nulo) ou altera um título. Na alteração, p_versao é a versão que a pessoa viu, e p_dados traz o título inteiro.
create function public.fin_titulo_guardar(p_id bigint, p_versao integer, p_dados jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare n public.fin_titulos; atual public.fin_titulos; abatido bigint; v bigint;
begin
  perform fin_privado.exigir();
  -- Uma gravação por vez: dois toques no botão não criam dois títulos.
  perform pg_catalog.pg_advisory_xact_lock(740061);
  n := jsonb_populate_record(null::public.fin_titulos, p_dados);
  n.descricao := trim(coalesce(n.descricao, '')); n.observacao := trim(coalesce(n.observacao, ''));
  n.forma := coalesce(n.forma, ''); n.codigo_barras := coalesce(n.codigo_barras, ''); n.previsto := coalesce(n.previsto, false);
  if n.tipo is null or n.tipo not in ('pagar', 'receber') then raise exception 'Informe se é a pagar ou a receber'; end if;
  if num_nonnulls(n.cliente_id, n.fornecedor_id) <> 1 then raise exception 'Escolha um cliente ou um fornecedor'; end if;
  if n.descricao = '' or n.vencimento is null then raise exception 'Informe a descrição e o vencimento'; end if;
  if n.valor_centavos is null or n.valor_centavos <= 0 then raise exception 'Informe o valor'; end if;
  if num_nonnulls(n.custo_cliente_id, n.custo_contrato_id, n.custo_equipamento_id, n.custo_visita_id) > 1 then raise exception 'Escolha só um centro de custo'; end if;
  n.emissao := coalesce(n.emissao, (now() at time zone 'America/Sao_Paulo')::date);
  n.competencia := date_trunc('month', coalesce(n.competencia, n.emissao)::timestamp)::date;
  if n.codigo_barras <> '' and exists (select 1 from public.fin_titulos where codigo_barras = n.codigo_barras and cancelado_em is null and id is distinct from p_id) then raise exception 'Este código de barras já está em outro título'; end if;
  if p_id is null then
    if not coalesce((p_dados->>'confirmar_repetido')::boolean, false) and exists (select 1 from public.fin_titulos t where t.cancelado_em is null and t.tipo = n.tipo
      and t.cliente_id is not distinct from n.cliente_id and t.fornecedor_id is not distinct from n.fornecedor_id and t.valor_centavos = n.valor_centavos and t.vencimento = n.vencimento)
      then raise exception 'Já há um título igual: mesma pessoa, valor e vencimento. Confirme se é outro'; end if;
    -- A origem é sempre manual aqui; as outras origens terão função própria.
    insert into public.fin_titulos (tipo, cliente_id, fornecedor_id, descricao, categoria_id, valor_centavos, emissao, competencia, vencimento, forma, codigo_barras,
      custo_cliente_id, custo_contrato_id, custo_equipamento_id, custo_visita_id, observacao, previsto, criado_por)
    values (n.tipo, n.cliente_id, n.fornecedor_id, n.descricao, n.categoria_id, n.valor_centavos, n.emissao, n.competencia, n.vencimento, n.forma, n.codigo_barras,
      n.custo_cliente_id, n.custo_contrato_id, n.custo_equipamento_id, n.custo_visita_id, n.observacao, n.previsto, (select auth.uid())) returning id into v;
    perform fin_privado.anotar('titulo_criar', jsonb_build_object('id', v, 'tipo', n.tipo, 'valor_centavos', n.valor_centavos, 'vencimento', n.vencimento));
    return v;
  end if;
  select * into atual from public.fin_titulos where id = p_id for update;
  if not found then raise exception 'Título não encontrado'; end if;
  if atual.versao is distinct from p_versao or atual.cancelado_em is not null then raise exception 'O título mudou. Atualize e confira de novo'; end if;
  select coalesce(sum(b.abatido_centavos), 0) into abatido from public.fin_baixas b where b.titulo_id = p_id and b.estornado_em is null;
  if abatido > 0 and (n.tipo, n.cliente_id, n.fornecedor_id) is distinct from (atual.tipo, atual.cliente_id, atual.fornecedor_id) then raise exception 'O título já tem baixa: estorne antes de trocar o tipo ou a pessoa'; end if;
  if n.valor_centavos < abatido then raise exception 'O valor não pode ficar menor que o já baixado'; end if;
  update public.fin_titulos set tipo = n.tipo, cliente_id = n.cliente_id, fornecedor_id = n.fornecedor_id, descricao = n.descricao, categoria_id = n.categoria_id, valor_centavos = n.valor_centavos,
    emissao = n.emissao, competencia = n.competencia, vencimento = n.vencimento, forma = n.forma, codigo_barras = n.codigo_barras, custo_cliente_id = n.custo_cliente_id, custo_contrato_id = n.custo_contrato_id,
    custo_equipamento_id = n.custo_equipamento_id, custo_visita_id = n.custo_visita_id, observacao = n.observacao, previsto = n.previsto and abatido = 0, versao = versao + 1, alterado_em = now() where id = p_id;
  perform fin_privado.anotar('titulo_alterar', jsonb_build_object('id', p_id, 'antes', to_jsonb(atual)));
  return p_id;
end $$;

create function public.fin_titulo_cancelar(p_id bigint, p_versao integer, p_motivo text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform fin_privado.exigir();
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo'; end if;
  perform 1 from public.fin_titulos where id = p_id for update;
  if exists (select 1 from public.fin_baixas where titulo_id = p_id and estornado_em is null) then raise exception 'O título tem baixa: estorne antes de cancelar'; end if;
  update public.fin_titulos set cancelado_em = now(), cancelado_por = (select auth.uid()), cancelado_motivo = trim(p_motivo), versao = versao + 1, alterado_em = now()
    where id = p_id and versao = p_versao and cancelado_em is null;
  if not found then raise exception 'O título mudou. Atualize e confira de novo'; end if;
  perform fin_privado.anotar('titulo_cancelar', jsonb_build_object('id', p_id, 'motivo', trim(p_motivo)));
end $$;

-- Baixa um ou vários títulos de uma vez. p_itens: [{titulo_id, versao, valor, juros, multa, desconto, retencao}], em centavos.
-- Com p_movimentacao, a data é a do extrato e a soma do dinheiro nunca passa do valor da movimentação.
create function public.fin_baixar(p_itens jsonb, p_data date, p_movimentacao uuid default null, p_observacao text default '') returns uuid language plpgsql security definer set search_path = '' as $$
declare i record; t public.fin_titulos; m public.fin_movimentacoes; g uuid := gen_random_uuid(); dia date := p_data; saldo bigint; usado bigint; total bigint := 0; abate bigint;
begin
  perform fin_privado.exigir();
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'Escolha pelo menos um título'; end if;
  if p_movimentacao is not null then
    select * into m from public.fin_movimentacoes where id = p_movimentacao for update;
    if not found then raise exception 'Movimentação não encontrada'; end if;
    if p_data is not null and p_data <> m.data then raise exception 'A data da baixa deve ser a do extrato'; end if;
    dia := m.data;
  end if;
  if dia is null or dia > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'Informe a data da baixa, até hoje'; end if;
  for i in select x.titulo_id, x.versao, coalesce(x.valor, 0) valor, coalesce(x.juros, 0) juros, coalesce(x.multa, 0) multa, coalesce(x.desconto, 0) desconto, coalesce(x.retencao, 0) retencao
    from jsonb_to_recordset(p_itens) x(titulo_id bigint, versao integer, valor bigint, juros bigint, multa bigint, desconto bigint, retencao bigint) order by x.titulo_id
  loop
    select * into t from public.fin_titulos where id = i.titulo_id for update;
    -- O mesmo título repetido no pedido cai aqui, porque a versão já subiu.
    if not found or t.versao is distinct from i.versao or t.cancelado_em is not null then raise exception 'O título mudou. Atualize e confira de novo'; end if;
    if least(i.valor, i.juros, i.multa, i.desconto, i.retencao) < 0 or i.valor < i.juros + i.multa then raise exception 'Confira os valores da baixa'; end if;
    abate := i.valor - i.juros - i.multa + i.desconto + i.retencao;
    if abate <= 0 then raise exception 'Informe o valor da baixa'; end if;
    select t.valor_centavos - coalesce(sum(b.abatido_centavos), 0) into saldo from public.fin_baixas b where b.titulo_id = t.id and b.estornado_em is null;
    if abate > saldo then raise exception 'A baixa passa do saldo do título. Separe juros e multa'; end if;
    if p_movimentacao is not null and (t.tipo = 'receber') <> (m.valor_centavos > 0) then raise exception 'Entrada baixa título a receber; saída baixa título a pagar'; end if;
    insert into public.fin_baixas (grupo, titulo_id, data, valor_centavos, juros_centavos, multa_centavos, desconto_centavos, retencao_centavos, movimentacao_id, observacao, criado_por)
      values (g, t.id, dia, i.valor, i.juros, i.multa, i.desconto, i.retencao, p_movimentacao, trim(coalesce(p_observacao, '')), (select auth.uid()));
    update public.fin_titulos set previsto = false, versao = versao + 1, alterado_em = now() where id = t.id;
    total := total + i.valor;
  end loop;
  if p_movimentacao is not null then
    select coalesce(sum(valor_centavos), 0) into usado from public.fin_baixas where movimentacao_id = p_movimentacao and estornado_em is null;
    if usado > abs(m.valor_centavos) then raise exception 'As baixas passam do valor da movimentação do extrato'; end if;
  end if;
  perform fin_privado.anotar('titulo_baixar', jsonb_build_object('grupo', g, 'data', dia, 'total_centavos', total, 'movimentacao', p_movimentacao, 'itens', p_itens));
  return g;
end $$;

create function public.fin_baixa_estornar(p_ids bigint[], p_motivo text) returns void language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  perform fin_privado.exigir();
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo'; end if;
  if coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Escolha a baixa'; end if;
  -- Mesma ordem de trava da baixa: primeiro os títulos.
  perform 1 from public.fin_titulos where id in (select titulo_id from public.fin_baixas where id = any(p_ids)) order by id for update;
  update public.fin_baixas set estornado_em = now(), estornado_por = (select auth.uid()), estornado_motivo = trim(p_motivo) where id = any(p_ids) and estornado_em is null;
  get diagnostics n = row_count;
  if n <> (select count(distinct x) from unnest(p_ids) x) then raise exception 'A baixa mudou. Atualize e confira de novo'; end if;
  update public.fin_titulos set versao = versao + 1, alterado_em = now() where id in (select titulo_id from public.fin_baixas where id = any(p_ids));
  perform fin_privado.anotar('baixa_estornar', jsonb_build_object('ids', p_ids, 'motivo', trim(p_motivo)));
end $$;

revoke all on function public.fin_fornecedor_guardar(uuid, jsonb), public.fin_titulo_guardar(bigint, integer, jsonb), public.fin_titulo_cancelar(bigint, integer, text), public.fin_baixar(jsonb, date, uuid, text), public.fin_baixa_estornar(bigint[], text) from public, anon;
grant execute on function public.fin_fornecedor_guardar(uuid, jsonb), public.fin_titulo_guardar(bigint, integer, jsonb), public.fin_titulo_cancelar(bigint, integer, text), public.fin_baixar(jsonb, date, uuid, text), public.fin_baixa_estornar(bigint[], text) to authenticated;

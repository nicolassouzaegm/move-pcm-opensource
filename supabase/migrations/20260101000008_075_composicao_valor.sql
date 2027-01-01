set check_function_bodies=off;
-- Composição do valor do serviço: vários itens de cobrança por serviço, com desconto, custo interno e histórico.
-- Aplicada na produção em 30/12/2026 (cópia prévia em backup_20261230b). Aditiva: só cria tabelas e funções; a única função trocada é pcm_price (068), que
-- continua igual para serviço sem composição. Não emite cobrança, conta a receber nem documento fiscal.
-- Depende de 067, 068 e 050. Retorno: 075-composicao-valor-retorno.sql. Ensaiada em tests/composicao-banco.test.mjs.
--
-- Chave do serviço (service_ref): 'visit:<uuid>', 'hist:<uuid>' ou 'plan:<id de plan_day_items>'.
-- Dinheiro sempre em centavos inteiros. Total da linha = arredondar(quantidade × unitário), meio para cima.

create table public.pcm_value_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 60),
  position int not null default 1000,
  active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create unique index pcm_value_category_name on public.pcm_value_categories (lower(name));
insert into public.pcm_value_categories (name, position)
select name, n::int * 10 from unnest(array['Serviço principal','Serviço adicional','Mão de obra','Hora técnica','Hora extra','Deslocamento',
  'Quilometragem','Pedágio','Alimentação','Pernoite','Hospedagem','Peças','Materiais','Consumíveis','Locação de equipamento','Frete',
  'Serviço terceirizado','Outros']) with ordinality x(name, n);

create table public.pcm_compositions (
  id uuid primary key default gen_random_uuid(),
  service_ref text not null unique check (service_ref ~ '^((visit|hist):[0-9a-f-]{36}|plan:(p-[0-9a-f-]{36}\|\d{4}-\d{2}|t-[0-9a-f-]{36}|e-\d{1,20}))$'),
  client_id uuid references public.clients(id),
  discount_kind text not null default 'reais' check (discount_kind in ('reais','percent')),
  -- 'reais': centavos. 'percent': centésimos de ponto percentual (10,5% = 1050).
  discount_value bigint not null default 0 check (discount_value >= 0),
  item_count int not null default 0,
  subtotal_cents bigint not null default 0 check (subtotal_cents between 0 and 99999999999),
  discount_cents bigint not null default 0,
  total_cents bigint not null default 0,
  version int not null default 1,
  last_request uuid not null,
  created_at timestamptz not null default now(),
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now(),
  check (discount_cents between 0 and subtotal_cents and total_cents = subtotal_cents - discount_cents)
);

create table public.pcm_composition_items (
  id uuid primary key default gen_random_uuid(),
  composition_id uuid not null references public.pcm_compositions(id) on delete cascade,
  position int not null,
  category_id uuid not null references public.pcm_value_categories(id),
  -- Nome da categoria no momento do lançamento: renomear a categoria não muda o que já foi registrado.
  category_name text not null,
  description text not null check (length(trim(description)) between 1 and 200),
  quantity numeric(12,3) not null check (quantity > 0),
  unit text not null check (unit in ('Unidade','Serviço','Hora','Diária','Quilômetro','Metro','Quilograma','Conjunto','Verba','Outras')),
  unit_cents bigint check (unit_cents between 0 and 99999999999),
  total_cents bigint generated always as (round(quantity * unit_cents)::bigint) stored,
  -- Custo interno por unidade. Nunca vira cobrança nem sai em documento do cliente.
  cost_cents bigint check (cost_cents between 0 and 99999999999),
  note text not null default '' check (length(note) <= 500)
);
create index pcm_composition_items_parent on public.pcm_composition_items (composition_id, position);

alter table public.pcm_value_categories enable row level security;
alter table public.pcm_compositions enable row level security;
alter table public.pcm_composition_items enable row level security;
revoke all on public.pcm_value_categories, public.pcm_compositions, public.pcm_composition_items from public, anon, authenticated;
grant select on public.pcm_value_categories, public.pcm_compositions, public.pcm_composition_items to authenticated;
grant select on public.pcm_value_categories, public.pcm_compositions, public.pcm_composition_items to service_role;
create policy pcm_value_category_read on public.pcm_value_categories for select to authenticated using ((select public.fin_tenho_acesso()));
create policy pcm_composition_read on public.pcm_compositions for select to authenticated using ((select public.fin_tenho_acesso()));
create policy pcm_composition_item_read on public.pcm_composition_items for select to authenticated using ((select public.fin_tenho_acesso()));

-- Cliente do serviço. Erro quando a chave não aponta para um serviço que existe.
create function pcm_private.composition_client(p_ref text) returns uuid language plpgsql stable security definer set search_path = '' as $$
declare kind text := split_part(coalesce(p_ref, ''), ':', 1); k text := substr(coalesce(p_ref, ''), position(':' in coalesce(p_ref, '')) + 1); c uuid;
begin
  if kind = 'visit' and k ~ '^[0-9a-f-]{36}$' then
    select client_id into c from public.visits where id = k::uuid and status = 'finalized';
  elsif kind = 'hist' and k ~ '^[0-9a-f-]{36}$' then
    select client_id into c from public.historical_attendances where id = k::uuid;
  elsif kind = 'plan' then
    select appointment_client into c from public.plan_day_items where id = k;
  end if;
  if not found then raise exception 'Serviço não encontrado. Atualize a tela.'; end if;
  return c;
end $$;

-- Motivo pelo qual a composição não pode mais mudar; nulo enquanto o faturamento está aberto.
create function pcm_private.composition_lock(p_ref text) returns text language plpgsql stable security definer set search_path = '' as $$
declare k text := substr(p_ref, position(':' in p_ref) + 1); c record; item text; ref text;
begin
  if p_ref like 'visit:%' then
    select batch, title_id into c from public.pcm_charges where visit_id = k::uuid;
    if c.title_id is not null then return 'Cobrança já registrada em A receber.'; end if;
    if c.batch is not null then return 'Serviço já agrupado em uma medição de cobrança.'; end if;
    item := 'v-' || k;
  elsif p_ref like 'hist:%' then item := 'h-' || k;
  else return null;
  end if;
  select reference into ref from public.billing_marks where voided_at is null and item = any(items) limit 1;
  if found then return 'Serviço marcado como faturado: ' || ref || '.'; end if;
  return null;
end $$;

-- Retrato completo (com custos). Uso interno: leitura do gestor e auditoria.
create function pcm_private.composition_snapshot(p_ref text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ref', p_ref, 'version', coalesce(c.version, 0),
    'discount_kind', coalesce(c.discount_kind, 'reais'), 'discount_value', coalesce(c.discount_value, 0),
    'subtotal_cents', coalesce(c.subtotal_cents, 0), 'discount_cents', coalesce(c.discount_cents, 0), 'total_cents', coalesce(c.total_cents, 0),
    'updated_at', c.updated_at, 'updated_by', (select name from public.profiles where id = c.updated_by),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'category_id', i.category_id, 'category_name', i.category_name,
        'description', i.description, 'quantity', i.quantity, 'unit', i.unit, 'unit_cents', i.unit_cents, 'total_cents', i.total_cents,
        'cost_cents', i.cost_cents, 'note', i.note) order by i.position) from public.pcm_composition_items i where i.composition_id = c.id), '[]'::jsonb),
    'charge', (select jsonb_build_object('cents', h.cents, 'description', h.description, 'batch', h.batch, 'title_id', h.title_id)
        from public.pcm_charges h where p_ref = 'visit:' || h.visit_id::text))
  from (select 1) one left join public.pcm_compositions c on c.service_ref = p_ref
$$;

revoke all on function pcm_private.composition_client(text), pcm_private.composition_lock(text), pcm_private.composition_snapshot(text) from public, anon, authenticated;

create function public.pcm_composition(p_ref text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform fin_privado.exigir();
  perform pcm_private.composition_client(p_ref);
  return pcm_private.composition_snapshot(p_ref) || jsonb_build_object('locked', pcm_private.composition_lock(p_ref),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'active', active) order by position, name), '[]'::jsonb) from public.pcm_value_categories));
end $$;

-- Grava a composição inteira numa transação. p_version é a versão que a tela leu (0 quando ainda não existia);
-- p_request identifica o clique: repetir o mesmo pedido não grava duas vezes.
create function public.pcm_save_composition(p_ref text, p_version int, p_request uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.pcm_compositions; customer uuid; old_state jsonb; lock_reason text; charged boolean := false;
  items jsonb := p_data -> 'items'; x jsonb; n int := 0; kind text := coalesce(p_data ->> 'discount_kind', 'reais'); d numeric;
  q numeric; price numeric; cost numeric; cat public.pcm_value_categories; old_items jsonb; prev jsonb; item_id uuid; cat_name text;
  subtotal numeric := 0; discount bigint; total bigint; v uuid;
begin
  perform fin_privado.exigir();
  if p_ref is null or p_request is null or p_version is null or jsonb_typeof(items) is distinct from 'array' then raise exception 'Confira os dados da composição'; end if;
  if jsonb_array_length(items) > 200 then raise exception 'No máximo 200 itens por serviço'; end if;
  perform pg_advisory_xact_lock(hashtextextended('pcm_composition:' || p_ref, 0));
  -- Mesma trava de pcm_mark_billed: não dá para marcar como faturado no meio da gravação.
  perform pg_advisory_xact_lock(hashtext('public.billing_marks'));
  customer := pcm_private.composition_client(p_ref);
  if p_ref like 'visit:%' then
    v := substr(p_ref, 7)::uuid;
    perform 1 from public.pcm_charges where visit_id = v for update;
    charged := found;
  end if;
  select * into c from public.pcm_compositions where service_ref = p_ref for update;
  if c.last_request = p_request then return public.pcm_composition(p_ref); end if;
  lock_reason := pcm_private.composition_lock(p_ref);
  if lock_reason is not null then raise exception 'Composição somente para leitura. %', lock_reason; end if;
  if coalesce(c.version, 0) <> p_version then
    raise exception 'Esta composição foi alterada por outra pessoa ou em outra tela. Recarregue antes de salvar.';
  end if;

  if kind not in ('reais', 'percent') then raise exception 'Tipo de desconto inválido'; end if;
  d := coalesce((p_data ->> 'discount_value')::numeric, 0);
  if d < 0 or d <> trunc(d) or d > (case when kind = 'percent' then 10000 else 99999999999 end) then raise exception 'Confira o desconto'; end if;

  old_state := pcm_private.composition_snapshot(p_ref);
  old_items := old_state -> 'items';
  if c.id is null then
    insert into public.pcm_compositions (service_ref, client_id, last_request, updated_by) values (p_ref, customer, p_request, auth.uid()) returning * into c;
  end if;
  delete from public.pcm_composition_items where composition_id = c.id;

  for x in select value from jsonb_array_elements(items) loop
    n := n + 1;
    item_id := nullif(x ->> 'id', '')::uuid;
    prev := null;
    select value into prev from jsonb_array_elements(old_items) where value ->> 'id' = item_id::text;
    -- Identificador só é aproveitado quando já era desta composição.
    if prev is null or exists (select 1 from public.pcm_composition_items where id = item_id) then item_id := gen_random_uuid(); end if;
    select * into cat from public.pcm_value_categories where id = nullif(x ->> 'category_id', '')::uuid;
    if not found then raise exception 'Item %: escolha a categoria', n; end if;
    if prev is not null and prev ->> 'category_id' = cat.id::text then cat_name := prev ->> 'category_name';
    elsif not cat.active then raise exception 'Item %: a categoria "%" está inativa', n, cat.name;
    else cat_name := cat.name;
    end if;
    q := (x ->> 'quantity')::numeric; price := (x ->> 'unit_cents')::numeric; cost := (x ->> 'cost_cents')::numeric;
    if length(trim(coalesce(x ->> 'description', ''))) not between 1 and 200 then raise exception 'Item %: informe a descrição (até 200 caracteres)', n; end if;
    if q is null or q <= 0 or q > 999999999 or q <> round(q, 3) then raise exception 'Item %: confira a quantidade (até 3 casas decimais)', n; end if;
    if price < 0 or price <> trunc(price) or price > 99999999999 or cost < 0 or cost <> trunc(cost) or cost > 99999999999
      or coalesce(round(q * price), 0) > 99999999999 or coalesce(round(q * cost), 0) > 99999999999 then raise exception 'Item %: confira os valores', n; end if;
    insert into public.pcm_composition_items (id, composition_id, position, category_id, category_name, description, quantity, unit, unit_cents, cost_cents, note)
    values (item_id, c.id, n, cat.id, cat_name, trim(x ->> 'description'), q, x ->> 'unit', price, cost, trim(coalesce(x ->> 'note', '')));
    subtotal := subtotal + coalesce(round(q * price), 0);
  end loop;

  if subtotal > 99999999999 then raise exception 'O subtotal passa do limite'; end if;
  discount := case when kind = 'percent' then round(subtotal * d / 10000) else d end;
  if discount > subtotal then raise exception 'O desconto não pode ser maior que o subtotal'; end if;
  total := subtotal - discount;
  update public.pcm_compositions set client_id = customer, discount_kind = kind, discount_value = d, item_count = n,
    subtotal_cents = subtotal, discount_cents = discount, total_cents = total, version = p_version + 1,
    last_request = p_request, updated_by = auth.uid(), updated_at = now() where id = c.id;

  -- Cobrança aberta acompanha o total. Só o valor: a descrição é a que o gestor escreveu no envio.
  if charged then
    if exists (select 1 from public.pcm_composition_items where composition_id = c.id and unit_cents is null) then
      raise exception 'Este serviço já foi enviado para cobrança: informe o valor de todos os itens.';
    end if;
    if total <= 0 then raise exception 'Este serviço já foi enviado para cobrança: o total não pode ficar zerado.'; end if;
    update public.pcm_charges set cents = total where visit_id = v and batch is null and title_id is null;
  end if;

  insert into public.audit_events (actor_id, entity_type, entity_id, action, old_values, new_values, reason)
  values (auth.uid(), 'pcm_compositions', c.id, case when p_version = 0 then 'insert' else 'update' end,
    case when p_version = 0 then null else old_state end, pcm_private.composition_snapshot(p_ref), p_ref);
  return public.pcm_composition(p_ref);
end $$;

create function public.pcm_save_category(p_id uuid, p_name text, p_active boolean default true) returns uuid language plpgsql security definer set search_path = '' as $$
declare r uuid; n text := trim(coalesce(p_name, ''));
begin
  perform fin_privado.exigir();
  if length(n) not between 1 and 60 then raise exception 'Informe o nome da categoria (até 60 caracteres)'; end if;
  if exists (select 1 from public.pcm_value_categories where lower(name) = lower(n) and id is distinct from p_id) then raise exception 'Já existe uma categoria com este nome'; end if;
  if p_id is null then
    insert into public.pcm_value_categories (name, active, created_by) values (n, coalesce(p_active, true), auth.uid()) returning id into r;
  else
    update public.pcm_value_categories set name = n, active = coalesce(p_active, true) where id = p_id returning id into r;
    if r is null then raise exception 'Categoria não encontrada'; end if;
  end if;
  return r;
end $$;

-- Valores para documento do cliente (OS). Nunca seleciona custo, observação interna ou categoria.
-- Sem composição, vale o valor enviado para cobrança; sem os dois, total nulo.
create function public.pcm_composition_document(p_refs text[], p_mode text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform fin_privado.exigir();
  if p_mode is null or p_mode not in ('total', 'discriminado') or coalesce(cardinality(p_refs), 0) > 500 then raise exception 'Confira a opção de valores'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('ref', u.ref,
      -- Item sem preço: o total ainda não existe (nem cai para o valor antigo).
      'subtotal_cents', case when m.incompleta then null when c.item_count > 0 then c.subtotal_cents else h.cents end,
      'discount_cents', case when c.item_count > 0 and not m.incompleta then c.discount_cents else 0 end,
      'total_cents', case when m.incompleta then null when c.item_count > 0 then c.total_cents else h.cents end,
      'items', case when p_mode = 'total' then '[]'::jsonb
        when c.item_count > 0 then (select jsonb_agg(jsonb_build_object('description', i.description, 'quantity', i.quantity, 'unit', i.unit,
            'unit_cents', i.unit_cents, 'total_cents', i.total_cents) order by i.position) from public.pcm_composition_items i where i.composition_id = c.id)
        when h.cents is not null then jsonb_build_array(jsonb_build_object('description', h.description, 'quantity', 1, 'unit', 'Serviço', 'unit_cents', h.cents, 'total_cents', h.cents))
        else '[]'::jsonb end) order by u.n), '[]'::jsonb) into r
  from unnest(p_refs) with ordinality u(ref, n)
  left join public.pcm_compositions c on c.service_ref = u.ref
  left join public.pcm_charges h on u.ref = 'visit:' || h.visit_id::text
  cross join lateral (select exists (select 1 from public.pcm_composition_items i where i.composition_id = c.id and i.unit_cents is null) as incompleta) m;
  return r;
end $$;

-- Igual à 068, com uma conferência a mais: com composição, o valor enviado é o total dela.
create or replace function public.pcm_price(v uuid, amount bigint, detail text, editing boolean default false)
returns void language plpgsql security definer set search_path='' as $$
declare composed bigint;
begin
 perform fin_privado.exigir();
 perform pg_advisory_xact_lock(hashtextextended('pcm_composition:visit:' || v::text, 0));
 if exists (select 1 from public.pcm_compositions c join public.pcm_composition_items i on i.composition_id = c.id
   where c.service_ref = 'visit:' || v::text and i.unit_cents is null) then
  raise exception 'A composição deste serviço tem item sem valor. Complete os itens antes de enviar para cobrança.';
 end if;
 select total_cents into composed from public.pcm_compositions where service_ref = 'visit:' || v::text and item_count > 0;
 if found and amount is distinct from composed then
  raise exception 'O valor deste serviço vem da composição (total %). Altere os itens da composição.',
   'R$ ' || translate(to_char(composed / 100.0, 'FM999,999,990.00'), ',.', '.,');
 end if;
 if editing then
  update public.pcm_charges set cents=amount,description=trim(detail) where visit_id=v and batch is null;
 else
  insert into public.pcm_charges(visit_id,day,client_id,description,cents,sent_by)
  select id,(started_at at time zone 'America/Sao_Paulo')::date,client_id,trim(detail),amount,auth.uid()
  from public.visits where id=v and status='finalized' and service_status='completed'
   and technician_id not in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002')
  on conflict do nothing;
 end if;
 if not found then raise exception 'Serviço indisponível, já enviado ou agrupado';end if;
end $$;

revoke all on function public.pcm_composition(text), public.pcm_save_composition(text, int, uuid, jsonb), public.pcm_save_category(uuid, text, boolean),
  public.pcm_composition_document(text[], text) from public, anon;
grant execute on function public.pcm_composition(text), public.pcm_save_composition(text, int, uuid, jsonb), public.pcm_save_category(uuid, text, boolean),
  public.pcm_composition_document(text[], text) to authenticated;

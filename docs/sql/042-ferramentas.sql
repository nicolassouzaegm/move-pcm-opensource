-- 11: patrimônio de ferramentas, com entrega, transferência, devolução, perda e aceite do termo.
-- APLICADA NA PRODUÇÃO em 26/12/2026, com aprovação de Alex. Aditiva: não altera tabela existente.
-- Ensaiada em tests/ferramentas-banco.test.mjs. Fotos e tela ficam para depois. Retorno: 042-ferramentas-retorno.sql.
create table public.tools (
  id uuid primary key default gen_random_uuid(),
  -- O que vai no QR da etiqueta.
  code text not null unique check (code ~ '^[A-Z0-9-]{3,30}$'),
  name text not null check (length(trim(name)) between 1 and 120),
  serial_number text not null default '' check (length(serial_number) <= 80),
  condition text not null default 'boa' check (condition in ('boa','desgastada','danificada')),
  calibration_due date,
  holder_id uuid references public.profiles(id),
  lost boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
-- Histórico: só acrescenta. Nenhum registro gera desconto ou cobrança.
create table public.tool_movements (
  id bigint generated always as identity primary key,
  tool_id uuid not null references public.tools(id),
  kind text not null check (kind in ('entrega','transferencia','devolucao','perda','recuperacao')),
  from_id uuid references public.profiles(id),
  to_id uuid references public.profiles(id),
  condition text not null check (condition in ('boa','desgastada','danificada')),
  note text not null default '' check (length(note) <= 500),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);
create index tool_movements_tool on public.tool_movements (tool_id, id desc);

create function pcm_private.tool_history_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  -- A única mudança permitida é o aceite de quem recebeu, uma vez.
  if tg_op = 'UPDATE' and old.accepted_at is null and new.accepted_at is not null
     and (to_jsonb(new) - 'accepted_at') = (to_jsonb(old) - 'accepted_at') then return new; end if;
  raise exception 'O histórico de ferramentas não pode ser alterado nem apagado';
end $$;
create trigger tool_history_guard before update or delete on public.tool_movements for each row execute function pcm_private.tool_history_guard();

alter table public.tools enable row level security;
alter table public.tool_movements enable row level security;
revoke all on public.tools, public.tool_movements from anon, authenticated;
grant select on public.tools, public.tool_movements to authenticated;
grant select, insert, update on public.tools, public.tool_movements to service_role;
create policy tools_read on public.tools for select to authenticated using (
  (select pcm_private.is_admin())
  or (holder_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active)));
create policy tool_movements_read on public.tool_movements for select to authenticated using (
  (select pcm_private.is_admin())
  or ((to_id = (select auth.uid()) or from_id = (select auth.uid())) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active)));

create function public.pcm_save_tool(p_id uuid, p_code text, p_name text, p_serial text, p_calibration date, p_active boolean default true)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  if p_id is null then
    insert into public.tools (code, name, serial_number, calibration_due, active) values (upper(trim(p_code)), trim(p_name), coalesce(trim(p_serial), ''), p_calibration, p_active) returning id into v;
  else
    if not p_active and exists (select 1 from public.tools where id = p_id and holder_id is not null) then raise exception 'Registre a devolução antes de desativar'; end if;
    update public.tools set code = upper(trim(p_code)), name = trim(p_name), serial_number = coalesce(trim(p_serial), ''), calibration_due = p_calibration, active = p_active where id = p_id returning id into v;
    if v is null then raise exception 'Ferramenta não encontrada'; end if;
  end if;
  return v;
end $$;

-- p_expected_holder é o responsável que a pessoa viu na tela: se mudou, nada é gravado (evita repetir o toque).
create function public.pcm_move_tool(p_tool uuid, p_kind text, p_expected_holder uuid, p_to uuid, p_condition text, p_note text default '')
returns bigint language plpgsql security definer set search_path = '' as $$
declare t public.tools; v bigint;
begin
  if not coalesce(pcm_private.is_admin(), false) then raise exception 'Acesso restrito à gestão' using errcode = '42501'; end if;
  select * into t from public.tools where id = p_tool and active for update;
  if t.id is null then raise exception 'Ferramenta indisponível'; end if;
  if t.holder_id is distinct from p_expected_holder then raise exception 'O responsável mudou. Atualize e confira de novo'; end if;
  if (p_kind = 'entrega' and (t.holder_id is not null or p_to is null or t.lost))
     or (p_kind = 'transferencia' and (t.holder_id is null or p_to is null or p_to = t.holder_id or t.lost))
     or (p_kind = 'devolucao' and (t.holder_id is null or p_to is not null or t.lost))
     or (p_kind = 'perda' and (p_to is not null or t.lost or coalesce(trim(p_note), '') = ''))
     or (p_kind = 'recuperacao' and (p_to is not null or not t.lost)) then
    raise exception 'Movimentação incompatível com a situação da ferramenta';
  end if;
  if p_to is not null and not exists (select 1 from public.profiles where id = p_to and active) then raise exception 'Pessoa indisponível'; end if;
  insert into public.tool_movements (tool_id, kind, from_id, to_id, condition, note, created_by)
  values (p_tool, p_kind, t.holder_id, p_to, p_condition, coalesce(trim(p_note), ''), (select auth.uid())) returning id into v;
  -- A perda mantém quem estava com ela, para a apuração.
  update public.tools set holder_id = case when p_kind = 'perda' then t.holder_id else p_to end, condition = p_condition,
    lost = case p_kind when 'perda' then true when 'recuperacao' then false else t.lost end where id = p_tool;
  return v;
end $$;

-- Termo de responsabilidade: só quem recebeu aceita, e só a entrega que ainda está valendo.
create function public.pcm_accept_tool(p_movement bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.tool_movements m set accepted_at = now()
   where m.id = p_movement and m.to_id = (select auth.uid()) and m.accepted_at is null
     and m.id = (select max(x.id) from public.tool_movements x where x.tool_id = m.tool_id)
     and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active);
  if not found then raise exception 'Não há termo pendente para você nesta movimentação'; end if;
end $$;

revoke all on function public.pcm_save_tool(uuid, text, text, text, date, boolean), public.pcm_move_tool(uuid, text, uuid, uuid, text, text), public.pcm_accept_tool(bigint), pcm_private.tool_history_guard() from public, anon;
grant execute on function public.pcm_save_tool(uuid, text, text, text, date, boolean), public.pcm_move_tool(uuid, text, uuid, uuid, text, text), public.pcm_accept_tool(bigint) to authenticated;

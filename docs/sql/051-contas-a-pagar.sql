-- 03a-2: radar de contas a pagar. APLICADA NA PRODUÇÃO em 27/12/2026, após backup com restauração conferida.
-- Aditiva: não altera tabela existente. Só anota: não paga, não agenda e não fala com o banco.
-- Retorno: 051-contas-a-pagar-retorno.sql. Ensaiada em tests/a-pagar-banco.test.mjs.
create table public.fin_a_pagar (
  id bigint generated always as identity primary key,
  -- Os 44 dígitos do código de barras, quando houver. Conta sem código (Pix, recibo) fica em branco.
  codigo text not null default '' check (codigo = '' or codigo ~ '^[0-9]{44}$'),
  beneficiario text not null check (length(trim(beneficiario)) between 1 and 160),
  valor_centavos bigint check (valor_centavos > 0),
  vencimento date not null,
  observacao text not null default '' check (length(observacao) <= 300),
  pago_em date,
  removido_em timestamptz,
  criado_por uuid not null references public.profiles(id),
  criado_em timestamptz not null default now()
);
-- O mesmo título não entra duas vezes, pago ou não.
create unique index fin_a_pagar_codigo on public.fin_a_pagar (codigo) where codigo <> '' and removido_em is null;

alter table public.fin_a_pagar enable row level security;
revoke all on public.fin_a_pagar from anon, authenticated;
grant select on public.fin_a_pagar to authenticated;
grant select, insert, update on public.fin_a_pagar to service_role;
create policy leitura on public.fin_a_pagar for select to authenticated using ((select fin_privado.autorizado()));

create function public.fin_a_pagar_guardar(p_codigo text, p_beneficiario text, p_valor bigint, p_vencimento date, p_observacao text default '') returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint; cod text := coalesce(p_codigo, ''); quem text := trim(coalesce(p_beneficiario, ''));
begin
  perform fin_privado.exigir();
  if quem = '' or p_vencimento is null then raise exception 'Informe quem recebe e o vencimento'; end if;
  if exists (select 1 from public.fin_a_pagar where removido_em is null and cod <> '' and codigo = cod) then raise exception 'Este código já está no radar'; end if;
  if cod = '' and exists (select 1 from public.fin_a_pagar where removido_em is null and codigo = '' and lower(beneficiario) = lower(quem) and vencimento = p_vencimento and valor_centavos is not distinct from p_valor)
    then raise exception 'Já há uma conta igual: mesmo beneficiário, valor e vencimento'; end if;
  insert into public.fin_a_pagar (codigo, beneficiario, valor_centavos, vencimento, observacao, criado_por)
  values (cod, quem, p_valor, p_vencimento, trim(coalesce(p_observacao, '')), (select auth.uid())) returning id into v;
  perform fin_privado.anotar('a_pagar_guardar', jsonb_build_object('id', v, 'valor_centavos', p_valor, 'vencimento', p_vencimento));
  return v;
end $$;

create function public.fin_a_pagar_marcar(p_id bigint, p_acao text, p_pago_em date default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform fin_privado.exigir();
  if p_acao = 'pago' then
    if p_pago_em is null or p_pago_em > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'Informe a data do pagamento, até hoje'; end if;
    update public.fin_a_pagar set pago_em = p_pago_em where id = p_id and removido_em is null and pago_em is null;
  elsif p_acao = 'reabrir' then
    update public.fin_a_pagar set pago_em = null where id = p_id and removido_em is null and pago_em is not null;
  elsif p_acao = 'remover' then
    update public.fin_a_pagar set removido_em = now() where id = p_id and removido_em is null and pago_em is null;
  else
    raise exception 'Ação desconhecida';
  end if;
  if not found then raise exception 'A conta mudou. Atualize e confira de novo'; end if;
  perform fin_privado.anotar('a_pagar_' || p_acao, jsonb_build_object('id', p_id, 'pago_em', p_pago_em));
end $$;

revoke all on function public.fin_a_pagar_guardar(text, text, bigint, date, text), public.fin_a_pagar_marcar(bigint, text, date) from public, anon;
grant execute on function public.fin_a_pagar_guardar(text, text, bigint, date, text), public.fin_a_pagar_marcar(bigint, text, date) to authenticated;

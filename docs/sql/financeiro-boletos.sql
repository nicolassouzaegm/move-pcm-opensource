-- Boletos do Financeiro. Rodar uma vez, depois de financeiro.sql. Segue as mesmas regras: a tela só lê, e toda gravação passa por função.
create sequence public.fin_boletos_numero;
revoke all on sequence public.fin_boletos_numero from public, anon, authenticated;

create table public.fin_boletos (
  id uuid primary key,
  numero text not null unique default 'MOVE-' || lpad(nextval('public.fin_boletos_numero')::text, 6, '0'), -- "seu número" no Inter
  pagador jsonb not null check (jsonb_typeof(pagador)='object' and length(trim(pagador->>'nome')) between 1 and 100 and length(pagador->>'documento') in (11,14)),
  valor_centavos bigint not null check (valor_centavos between 250 and 9999999999),
  vencimento date not null,
  dias_apos_vencimento integer not null default 30 check (dias_apos_vencimento between 0 and 60),
  multa_percentual numeric(5,2) not null default 0 check (multa_percentual between 0 and 10),
  juros_mensal numeric(5,2) not null default 0 check (juros_mensal between 0 and 10),
  mensagem text not null default '' check (length(mensagem) <= 390),
  -- O que aconteceu aqui. A situação do pagamento, abaixo, é sempre a que o Inter informou.
  estado text not null default 'preparado' check (estado in ('preparado','emitindo','emitido','incerto','recusado')),
  codigo_inter text unique,
  situacao text,
  situacao_em date,
  recebido_centavos bigint,
  linha_digitavel text,
  pix_copia_cola text,
  cancelar_motivo text check (length(trim(cancelar_motivo)) between 3 and 50),
  erro text,
  criado_por uuid not null references auth.users(id),
  criado_em timestamptz not null default clock_timestamp(),
  iniciado_em timestamptz,
  consultado_em timestamptz,
  check ((estado='emitido') = (codigo_inter is not null))
);
create index fin_boletos_vencimento on public.fin_boletos (vencimento desc);
alter table public.fin_boletos enable row level security;
revoke all on public.fin_boletos from anon, authenticated;
grant select on public.fin_boletos to authenticated;
grant select on public.fin_boletos to service_role;
create policy leitura on public.fin_boletos for select to authenticated using ((select fin_privado.autorizado()));
create trigger fin_boletos_sem_apagar before delete on public.fin_boletos for each row execute function fin_privado.so_acrescenta();
create trigger fin_boletos_sem_limpeza before truncate on public.fin_boletos for each statement execute function fin_privado.so_acrescenta();

-- ---------- Funções da tela ----------
/* O id nasce no formulário: clicar duas vezes devolve o mesmo boleto. */
create function public.fin_criar_boleto(p_id uuid, p_dados jsonb) returns uuid language plpgsql security definer set search_path='' as $$
begin
  perform fin_privado.exigir();
  if (p_dados->>'vencimento')::date < (now() at time zone 'America/Sao_Paulo')::date then raise exception 'O vencimento já passou'; end if;
  insert into public.fin_boletos (id,pagador,valor_centavos,vencimento,dias_apos_vencimento,multa_percentual,juros_mensal,mensagem,criado_por)
  values (p_id, p_dados->'pagador', (p_dados->>'valor_centavos')::bigint, (p_dados->>'vencimento')::date, (p_dados->>'dias_apos_vencimento')::integer,
    (p_dados->>'multa_percentual')::numeric, (p_dados->>'juros_mensal')::numeric, coalesce(p_dados->>'mensagem',''), auth.uid())
  on conflict (id) do nothing;
  if found then perform fin_privado.anotar('criar_boleto', jsonb_build_object('boleto',p_id,'valor_centavos',p_dados->'valor_centavos','vencimento',p_dados->'vencimento')); end if;
  return p_id;
end $$;

create function public.fin_descartar_boleto(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
  perform fin_privado.exigir();
  update public.fin_boletos set estado='recusado', erro='Descartado antes de emitir' where id=p_id and estado='preparado';
  if not found then raise exception 'Este boleto já saiu para o Inter'; end if;
  perform fin_privado.anotar('descartar_boleto', jsonb_build_object('boleto',p_id));
end $$;

create function public.fin_pedir_cancelamento_boleto(p_id uuid, p_motivo text) returns void language plpgsql security definer set search_path='' as $$
begin
  perform fin_privado.exigir();
  update public.fin_boletos set cancelar_motivo=trim(p_motivo), erro=null where id=p_id and estado='emitido' and situacao in ('A_RECEBER','ATRASADO');
  if not found then raise exception 'Só dá para cancelar boleto em aberto'; end if;
  perform fin_privado.anotar('cancelar_boleto', jsonb_build_object('boleto',p_id,'motivo',p_motivo));
end $$;

-- ---------- Funções do servidor ----------
/* Marca "emitindo" antes de falar com o Inter. Só a primeira chamada recebe o boleto. */
create function public.fin_srv_reservar_boleto(p_id uuid) returns setof public.fin_boletos language sql security definer set search_path='' as $$
  update public.fin_boletos set estado='emitindo', iniciado_em=clock_timestamp(), erro=null where id=p_id and estado='preparado' returning *
$$;

create function public.fin_srv_concluir_boleto(p_id uuid, p_estado text, p_codigo text, p_erro text) returns void language plpgsql security definer set search_path='' as $$
declare b public.fin_boletos;
begin
  if p_estado not in ('emitido','incerto','recusado') then raise exception 'Estado inválido'; end if;
  update public.fin_boletos set estado=p_estado, codigo_inter=p_codigo, situacao=case when p_estado='emitido' then 'EM_PROCESSAMENTO' end, erro=left(p_erro,300)
   where id=p_id and estado in ('emitindo','incerto') returning * into b;
  if b.id is null then raise exception 'Boleto não está em emissão'; end if;
  insert into public.fin_eventos (quem,acao,detalhe) values (b.criado_por,'boleto_'||p_estado,jsonb_build_object('boleto',p_id,'codigo',p_codigo,'erro',p_erro));
end $$;

/* Boletos que ainda podem mudar no Inter, começando pelos consultados há mais tempo. */
create function public.fin_srv_boletos_a_consultar(p_limite integer) returns setof public.fin_boletos language plpgsql security definer set search_path='' as $$
begin
  -- Ficou "emitindo" por tempo demais: o servidor caiu no meio, e só o Inter sabe se o boleto existe.
  update public.fin_boletos set estado='incerto', erro='Interrompido durante a emissão' where estado='emitindo' and iniciado_em<now()-interval '3 minutes';
  return query select * from public.fin_boletos b
    where b.estado='incerto' or (b.estado='emitido' and b.situacao not in ('RECEBIDO','MARCADO_RECEBIDO','CANCELADO','EXPIRADO','FALHA_EMISSAO'))
    order by b.consultado_em nulls first, b.criado_em limit p_limite;
end $$;

create function public.fin_srv_situacao_boleto(p_id uuid, p_dados jsonb) returns void language plpgsql security definer set search_path='' as $$
declare v_antes text;
begin
  select situacao into v_antes from public.fin_boletos where id=p_id and estado='emitido' for update;
  if not found then raise exception 'Boleto não emitido'; end if;
  update public.fin_boletos set situacao=p_dados->>'situacao', situacao_em=(p_dados->>'situacao_em')::date, recebido_centavos=(p_dados->>'recebido_centavos')::bigint,
    linha_digitavel=coalesce(p_dados->>'linha_digitavel',linha_digitavel), pix_copia_cola=coalesce(p_dados->>'pix_copia_cola',pix_copia_cola), consultado_em=clock_timestamp()
  where id=p_id;
  if v_antes is distinct from p_dados->>'situacao' then
    insert into public.fin_eventos (acao,detalhe) values ('boleto_situacao',jsonb_build_object('boleto',p_id,'de',v_antes,'para',p_dados->>'situacao'));
  end if;
end $$;

/* O Inter recusou o cancelamento: o boleto continua valendo. */
create function public.fin_srv_cancelamento_recusado(p_id uuid, p_erro text) returns void language sql security definer set search_path='' as $$
  update public.fin_boletos set cancelar_motivo=null, erro=left(p_erro,300) where id=p_id
$$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as nome, p.proname from pg_proc p where p.pronamespace='public'::regnamespace
    and p.proname in ('fin_criar_boleto','fin_descartar_boleto','fin_pedir_cancelamento_boleto','fin_srv_reservar_boleto','fin_srv_concluir_boleto','fin_srv_boletos_a_consultar','fin_srv_situacao_boleto','fin_srv_cancelamento_recusado') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.nome);
    execute format('grant execute on function %s to %s', f.nome, case when f.proname like 'fin\_srv\_%' then 'service_role' else 'authenticated' end);
  end loop;
end $$;

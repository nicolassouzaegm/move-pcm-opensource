set check_function_bodies=off;
-- Uma medição, uma DPS e um boleto (o UUID da medição é o id do Inter local).
create table public.pcm_nfse(
 batch uuid primary key,
 sequencia bigint generated always as identity unique,
 estado text not null check(estado in ('rascunho','enviando','pendente','autorizada','externa','rejeitada')),
 ambiente text check(ambiente in ('1','2')),
 protocolo text, numero text, dps text, xml text, pdf text,
 criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now(),
 check(estado not in ('autorizada','externa') or nullif(trim(numero),'') is not null),
 check(estado<>'autorizada' or (protocolo is not null and xml is not null and pdf is not null)),
 check(length(pdf)<=7000000 and length(xml)<=2000000)
);
alter table public.pcm_nfse enable row level security;
revoke all on public.pcm_nfse from public,anon,authenticated;
grant select on public.pcm_nfse to authenticated;
grant select,insert,update on public.pcm_nfse to service_role;
create policy fiscal_gestao on public.pcm_nfse for select to authenticated using ((select public.fin_tenho_acesso()));
grant select on public.pcm_charges to service_role;
create function fin_privado.validar_medicao() returns trigger language plpgsql security definer set search_path='' as $$
declare c public.pcm_charges; doc text; nome text;
begin
 if tg_op='UPDATE' and new.estado<>'emitindo' and new.estado<>'preparado' then return new;end if;
 select * into c from public.pcm_charges where batch=new.id limit 1;
 if not found then return new;end if;
 select regexp_replace(upper(tax_document),'[^0-9A-Z]','','g'),trim(name) into doc,nome from public.clients where id=c.client_id and active;
 if c.title_id is not null or c.document_type not like '%Boleto%' or new.vencimento<>c.due or
 new.valor_centavos<>(select sum(cents) from public.pcm_charges where batch=new.id) or
 nullif(doc,'') is null or doc is distinct from new.pagador->>'documento' or nome is distinct from trim(new.pagador->>'nome')
 then raise exception 'Confira cadastro do pagador, total e vencimento da medição';end if;
 return new;
end $$;
create trigger pcm_boleto_medicao before insert or update of estado on public.fin_boletos
 for each row execute function fin_privado.validar_medicao();

-- Somente valores integralmente liquidados pelo Inter, sem abatimentos anteriores.
create function fin_privado.liquidar_medicao(k uuid) returns void language plpgsql security definer set search_path='' as $$
declare b public.fin_boletos; t public.fin_titulos;
begin
 select * into b from public.fin_boletos where id=k and estado='emitido' and situacao='RECEBIDO' and situacao_em is not null;
 if not found then return;end if;
 select * into t from public.fin_titulos where id=(select title_id from public.pcm_charges where batch=k limit 1) and cancelado_em is null for update;
 if not found or b.recebido_centavos is distinct from t.valor_centavos or b.valor_centavos<>t.valor_centavos
 or exists(select 1 from public.fin_baixas where titulo_id=t.id) then return;end if;
 insert into public.fin_baixas(grupo,titulo_id,data,valor_centavos,observacao,criado_por)
 values(k,t.id,b.situacao_em,b.recebido_centavos,'Liquidação confirmada pelo Inter · '||b.numero,b.criado_por);
 update public.fin_titulos set versao=versao+1,alterado_em=now() where id=t.id;
end $$;
create function fin_privado.inter_medicao() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.situacao='RECEBIDO' and exists(select 1 from public.pcm_charges where batch=new.id and title_id is not null) then
  perform fin_privado.liquidar_medicao(new.id);
 end if;
 return new;
end $$;
create trigger pcm_inter_medicao after update of situacao,recebido_centavos on public.fin_boletos for each row execute function fin_privado.inter_medicao();
revoke all on function fin_privado.liquidar_medicao,fin_privado.inter_medicao,fin_privado.validar_medicao from public,anon,authenticated;

create or replace function public.pcm_complete_charge(k uuid,nf text)
returns bigint language plpgsql security definer set search_path='' as $$
declare c public.pcm_charges; total bigint; title bigint; ref text:=''; nota public.pcm_nfse;
begin
 perform fin_privado.exigir();
 select * into c from public.pcm_charges where batch=k order by visit_id limit 1 for update;
 if not found or c.title_id is not null then raise exception 'Medição indisponível ou já cobrada';end if;
 select sum(cents) into total from public.pcm_charges where batch=k;
 if c.document_type like '%Boleto%' then
  select numero into ref from public.fin_boletos where id=k and valor_centavos=total and vencimento=c.due and estado='emitido'
    and situacao in ('A_RECEBER','ATRASADO','RECEBIDO') and cancelar_motivo is null for update;
  if not found then raise exception 'Aguarde a confirmação do registro pelo Inter e atualize a situação do boleto';end if;
  ref:='Boleto '||ref;
 end if;
 if c.document_type like '%NF%' then
  insert into public.pcm_nfse(batch,estado) values(k,'rascunho') on conflict do nothing;
  select * into nota from public.pcm_nfse where batch=k for update;
  if nota.estado in ('enviando','pendente') then raise exception 'Consulte o protocolo fiscal antes de concluir';end if;
  if nota.estado='autorizada' and nota.ambiente<>'1' then raise exception 'Nota de homologação';end if;
  if nota.estado in ('autorizada','externa') then nf:=nota.numero;
  else
   if nullif(trim(nf),'') is null then raise exception 'Informe o número da NF emitida';end if;
   update public.pcm_nfse set estado='externa',numero=trim(nf),atualizado_em=now() where batch=k;
  end if;
  ref:=concat_ws(' · ',nullif(ref,''),'NF '||trim(nf));
 else nf:=null;
 end if;
 title:=public.fin_titulo_guardar(null,null,jsonb_build_object('tipo','receber','cliente_id',c.client_id,
  'descricao','Medição '||left(k::text,8)||' · '||ref,'valor_centavos',total,'vencimento',c.due,
  'forma',case when c.document_type like '%Boleto%' then 'boleto' else 'outra' end));
 update public.pcm_charges set title_id=title,invoice=nf where batch=k;
 perform fin_privado.liquidar_medicao(k);
 return title;
end $$;

-- O Inter recusou explicitamente. Não reutilizar um envio incerto.
create function public.pcm_retry_boleto(k uuid,dados jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 perform fin_privado.exigir();
 update public.fin_boletos set estado='preparado',erro=null,iniciado_em=null,
  pagador=dados->'pagador',dias_apos_vencimento=(dados->>'dias_apos_vencimento')::int,
  multa_percentual=(dados->>'multa_percentual')::numeric,juros_mensal=(dados->>'juros_mensal')::numeric,
  mensagem=coalesce(dados->>'mensagem','')
 where id=k and estado='recusado' and codigo_inter is null and situacao is null
 and erro not like '%não foi localizado%' and erro not like '%não encontrado%'
 and vencimento>=(now() at time zone 'America/Sao_Paulo')::date
 and exists(select 1 from public.pcm_charges where batch=k and title_id is null);
 if not found then raise exception 'Confira a situação no Inter antes de nova emissão';end if;
 perform fin_privado.anotar('corrigir_boleto',jsonb_build_object('boleto',k));
end $$;
revoke all on function public.pcm_retry_boleto from public,anon;
grant execute on function public.pcm_retry_boleto to authenticated;

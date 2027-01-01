set check_function_bodies=off;
-- NFS-e Nacional de Governador Valadares. A sequência de produção é exclusiva da série 10001.
create sequence public.pcm_dps_10001 as bigint minvalue 1 maxvalue 999999999999999 start 1 no cycle;
revoke all on sequence public.pcm_dps_10001 from public,anon,authenticated,service_role;

alter table public.pcm_nfse
 add column nacional bigint unique check(nacional between 1 and 999999999999999),
 add column retorno text check(length(retorno)<=600),
 add column cancelamento text check(cancelamento in ('solicitado','confirmado','rejeitado')),
 add column motivo text check(length(motivo) between 15 and 255),
 add column evento_xml text check(length(evento_xml)<=2000000),
 add column operador uuid,
 add constraint pcm_nfse_evento check(cancelamento is null or
    (nacional is not null and estado='autorizada' and motivo is not null and
       (cancelamento<>'confirmado' or evento_xml is not null))),
 drop constraint pcm_nfse_check1,
 add constraint pcm_nfse_documentos check(estado<>'autorizada' or
   (protocolo is not null and xml is not null and (pdf is not null or
    (nacional is not null and ambiente='1' and protocolo ~ '^[0-9A-Z]{50}$'))));
create unique index pcm_nfse_chave_nacional on public.pcm_nfse(protocolo) where nacional is not null and protocolo is not null;
create table public.pcm_nfse_historico(
 id bigint generated always as identity primary key, batch uuid not null references public.pcm_nfse,
 momento timestamptz not null default now(), operador uuid, estado text, nacional bigint,
 cancelamento text, retorno text, numero text, motivo text
);
alter table public.pcm_nfse_historico enable row level security;
revoke all on public.pcm_nfse_historico from public,anon,authenticated,service_role;
grant select on public.pcm_nfse_historico to authenticated;
create policy historico_gestao on public.pcm_nfse_historico for select to authenticated using ((select public.fin_tenho_acesso()));

-- Reserva uma única vez, sem reaproveitar o contador de notas externas e de testes.
create function public.pcm_reservar_dps(p_batch uuid,p_operador uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare n public.pcm_nfse;
begin
 if not exists(select from public.profiles where id=p_operador and active and role='admin') then raise exception 'Acesso restrito';end if;
 perform 1 from public.pcm_charges where batch=p_batch and title_id is null and document_type like '%NF%' order by visit_id limit 1 for update;
 if not found then raise exception 'Medição indisponível';end if;
 insert into public.pcm_nfse(batch,estado,operador) values(p_batch,'rascunho',p_operador) on conflict do nothing;
 select * into n from public.pcm_nfse where batch=p_batch for update;
 if n.estado not in ('rascunho','rejeitada') then raise exception 'Consulte a nota existente';end if;
 if n.nacional is null then
  update public.pcm_nfse set nacional=nextval('public.pcm_dps_10001'),operador=p_operador,atualizado_em=clock_timestamp()
   where batch=p_batch returning * into n;
 end if;
 return n.nacional;
end $$;
revoke all on function public.pcm_reservar_dps(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pcm_reservar_dps(uuid,uuid) to service_role;

create function fin_privado.auditar_nfse() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.nacional is not null then
  if old.nacional is not null and old.nacional is distinct from new.nacional then raise exception 'Reserva imutável';end if;
  if old.estado in ('enviando','pendente','autorizada') and
      (new.dps is distinct from old.dps or new.ambiente is distinct from old.ambiente or new.estado in ('rascunho','externa')) then
     raise exception 'Consulte o protocolo antes de alterar a DPS';end if;
  if old.estado='autorizada' and (new.estado<>'autorizada' or new.numero is distinct from old.numero or
     new.protocolo is distinct from old.protocolo or new.xml is distinct from old.xml) then raise exception 'NF autorizada não pode ser substituída';end if;
  if old.cancelamento='confirmado' and (new.cancelamento is distinct from old.cancelamento or new.evento_xml is distinct from old.evento_xml)
    then raise exception 'Cancelamento já confirmado';end if;
  insert into public.pcm_nfse_historico(batch,operador,estado,nacional,cancelamento,retorno,numero,motivo)
    values(new.batch,coalesce(auth.uid(),new.operador),new.estado,new.nacional,new.cancelamento,new.retorno,new.numero,new.motivo);
 end if;
 return new;
end $$;
create trigger pcm_nfse_auditoria after update on public.pcm_nfse for each row execute function fin_privado.auditar_nfse();
create function fin_privado.bloquear_nf_cancelada() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.title_id is not null and new.title_id is distinct from old.title_id and
   exists(select from public.pcm_nfse where batch=new.batch and cancelamento in ('solicitado','confirmado'))
   then raise exception 'Confira o cancelamento da NFS-e antes de registrar a cobrança';end if;
 return new;
end $$;
create trigger pcm_fatura_cancelada before update of title_id on public.pcm_charges for each row execute function fin_privado.bloquear_nf_cancelada();
revoke all on function fin_privado.auditar_nfse(),fin_privado.bloquear_nf_cancelada() from public,anon,authenticated;

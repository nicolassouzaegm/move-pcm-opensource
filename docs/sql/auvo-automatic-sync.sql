-- Integração automática PCM ↔ Auvo e cadastro de clientes pelo PCM.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Segredo gerado e mantido somente no banco; autoriza as chamadas agendadas.
select vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'pcm_cron')
 where not exists (select 1 from vault.secrets where name='pcm_cron');

create function public.pcm_cron_ok(p_secret text) returns boolean language sql security definer set search_path='' as
$$ select exists(select 1 from vault.decrypted_secrets where name='pcm_cron' and decrypted_secret=p_secret) $$;
revoke all on function public.pcm_cron_ok(text) from public,anon,authenticated;
grant execute on function public.pcm_cron_ok(text) to service_role;

alter table public.clients alter column auvo_id drop not null;
alter table public.clients add column auvo_dirty boolean not null default false, add column auvo_error text;
alter table public.equipment add column auvo_dirty boolean not null default false, add column auvo_error text;

-- Só alterações feitas por usuários entram na fila de envio; a leitura do Auvo não.
create function pcm_private.mark_client_dirty() returns trigger language plpgsql set search_path='' as $$
begin
 if (select auth.uid()) is null then return new; end if;
 if tg_op='INSERT' or (new.name,new.tax_document,new.address,new.postal_code,new.city,new.state,new.phone,new.email,new.active)
   is distinct from (old.name,old.tax_document,old.address,old.postal_code,old.city,old.state,old.phone,old.email,old.active) then
  new.auvo_dirty:=true; new.auvo_error:=null;
 end if;
 return new;
end $$;
create trigger pcm_mark_client_dirty before insert or update on public.clients for each row execute function pcm_private.mark_client_dirty();

create function pcm_private.mark_equipment_dirty() returns trigger language plpgsql set search_path='' as $$
begin
 if (select auth.uid()) is null then return new; end if;
 if tg_op='INSERT' or (new.name,new.manufacturer_model,new.asset_code,new.client_id,new.installation_status,new.active)
   is distinct from (old.name,old.manufacturer_model,old.asset_code,old.client_id,old.installation_status,old.active) then
  new.auvo_dirty:=true; new.auvo_error:=null;
 end if;
 return new;
end $$;
create trigger pcm_mark_equipment_dirty before insert or update on public.equipment for each row execute function pcm_private.mark_equipment_dirty();

create function public.pcm_save_client(p_id uuid,p_name text,p_document text,p_address text,p_postal text,p_city text,p_state text,p_phone text,p_email text,p_active boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if not pcm_private.is_admin() then raise exception 'Acesso restrito'; end if;
 if nullif(trim(p_name),'') is null then raise exception 'Informe o nome do cliente'; end if;
 perform pg_catalog.pg_advisory_xact_lock(837220);
 if exists(select 1 from public.clients c where c.id is distinct from p_id and c.active and (lower(trim(c.name))=lower(trim(p_name))
   or (length(regexp_replace(coalesce(p_document,''),'\D','','g'))>=11 and regexp_replace(coalesce(c.tax_document,''),'\D','','g')=regexp_replace(p_document,'\D','','g'))))
   and (p_id is null) then raise exception 'Já existe um cliente com este nome ou CNPJ/CPF. Use a busca.'; end if;
 if p_id is null then
  insert into public.clients(name,tax_document,address,postal_code,city,state,phone,email,active)
  values(trim(p_name),nullif(trim(p_document),''),nullif(trim(p_address),''),nullif(trim(p_postal),''),nullif(trim(p_city),''),nullif(trim(p_state),''),nullif(trim(p_phone),''),nullif(trim(p_email),''),coalesce(p_active,true)) returning id into v_id;
 else
  update public.clients set name=trim(p_name),tax_document=nullif(trim(p_document),''),address=nullif(trim(p_address),''),postal_code=nullif(trim(p_postal),''),city=nullif(trim(p_city),''),state=nullif(trim(p_state),''),phone=nullif(trim(p_phone),''),email=nullif(trim(p_email),''),active=coalesce(p_active,true) where id=p_id returning id into v_id;
  if v_id is null then raise exception 'Cliente não encontrado'; end if;
 end if;
 return v_id;
end $$;
revoke all on function public.pcm_save_client(uuid,text,text,text,text,text,text,text,text,boolean) from public,anon;
grant execute on function public.pcm_save_client(uuid,text,text,text,text,text,text,text,text,boolean) to authenticated;

-- Cadastros novos ainda sem ID do Auvo não podem ficar fora da fila.
do $do$ declare d text; begin
 d:=pg_get_functiondef('public.pcm_auvo_claim(uuid)'::regprocedure);
 d:=replace(d,'e.auvo_id not like','coalesce(e.auvo_id,'''') not like');
 d:=replace(d,'c.auvo_id not like','coalesce(c.auvo_id,'''') not like');
 execute d;
end $do$;

-- Chamada interna das funções. A chave pública só atende a verificação do gateway.
create function pcm_private.auvo_call(p_function text,p_body jsonb,p_anon text) returns bigint language sql security definer set search_path='' as $$
 select net.http_post(url:='https://your-project-ref.supabase.co/functions/v1/'||p_function,
  headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||p_anon,
   'x-pcm-cron',(select decrypted_secret from vault.decrypted_secrets where name='pcm_cron')),
  body:=p_body,timeout_milliseconds:=120000)
$$;
revoke all on function pcm_private.auvo_call(text,jsonb,text) from public,anon,authenticated;

-- Agendador (aplicado em produção). <ANON_KEY> é a chave pública do projeto.
create or replace function pcm_private.auvo_tick() returns void language plpgsql security definer set search_path='' as $$
declare k constant text:='<ANON_KEY>'; r record;
begin
 if exists(select 1 from public.clients where (auvo_id is null or auvo_dirty) and auvo_error is null)
  or exists(select 1 from public.equipment where (auvo_id is null or auvo_dirty) and auvo_error is null) then
  perform pcm_private.auvo_call('auvo-sync','{"resource":"push"}',k);
 end if;
 if exists(select 1 from public.auvo_delivery_settings where enabled) then
  for r in select id from public.integration_outbox where status in ('pending','failed')
    and next_attempt_at<=now()-case when attempts>10 then interval '1 hour' else interval '0' end order by created_at limit 3 loop
   perform pcm_private.auvo_call('auvo-delivery',jsonb_build_object('action','deliver','id',r.id),k);
  end loop;
 end if;
end $$;
create or replace function pcm_private.auvo_pull(p_resource text) returns void language sql security definer set search_path='' as $$
 select pcm_private.auvo_call('auvo-sync',jsonb_build_object('resource',p_resource),'<ANON_KEY>') $$;
select cron.schedule('pcm-auvo-envio','* * * * *','select pcm_private.auvo_tick()');
select cron.schedule('pcm-auvo-clientes','7 * * * *','select pcm_private.auvo_pull(''customers'')');
select cron.schedule('pcm-auvo-equipamentos','17 * * * *','select pcm_private.auvo_pull(''equipments'')');
select cron.schedule('pcm-auvo-usuarios','27 */6 * * *','select pcm_private.auvo_pull(''users'')');
select cron.schedule('pcm-auvo-servicos','37 */6 * * *','select pcm_private.auvo_pull(''taskTypes'')');

-- Cadastro de serviços, nova tentativa de envio e "Outros serviços" aceitando novos tipos.
create function public.pcm_save_service(p_id uuid,p_name text,p_active boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid; begin
 if not pcm_private.is_admin() then raise exception 'Acesso restrito'; end if;
 if nullif(trim(p_name),'') is null then raise exception 'Informe o nome do serviço'; end if;
 if exists(select 1 from public.service_types where id is distinct from p_id and lower(name)=lower(trim(p_name))) then raise exception 'Já existe um serviço com este nome'; end if;
 if p_id is null then insert into public.service_types(name,kind,active) values(trim(p_name),'other',true) returning id into v;
 else update public.service_types set active=coalesce(p_active,true), name=case when kind='other' and auvo_id is null and name not in ('Ascensão','Engenharia / laudo') then trim(p_name) else name end where id=p_id returning id into v; end if;
 return v;
end $$;
revoke all on function public.pcm_save_service(uuid,text,boolean) from public,anon;
grant execute on function public.pcm_save_service(uuid,text,boolean) to authenticated;
create function public.pcm_auvo_retry() returns void language plpgsql security definer set search_path='' as $$
begin
 if not pcm_private.is_admin() then raise exception 'Acesso restrito'; end if;
 update public.clients set auvo_error=null where auvo_error is not null;
 update public.equipment set auvo_error=null where auvo_error is not null;
 update public.integration_outbox set next_attempt_at=now(),attempts=0 where status='failed';
end $$;
revoke all on function public.pcm_auvo_retry() from public,anon;
grant execute on function public.pcm_auvo_retry() to authenticated;
do $do$ declare d text; begin
 d:=pg_get_functiondef('pcm_private.finish_other(uuid,uuid,timestamptz,timestamptz,text,text,text,text,text,text,jsonb,jsonb,uuid,uuid)'::regprocedure);
 d:=replace(d,'name in (''Execução de Serviços'',''Visita técnica'',''Manutenção Preventiva avulsa'',''Ascensão'')','name not in (''Manutenção Preventiva mensal'',''Manutenção Corretiva'',''Instalação'',''Desmontagem'')');
 execute d;
end $do$;

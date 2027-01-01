-- Editar e excluir atendimentos. Gestão: qualquer um; técnico/auxiliar: só os próprios.
-- Excluir = status 'void' (sai das telas e indicadores, permanece na auditoria).
create table if not exists public.auvo_removals(
 id uuid primary key default gen_random_uuid(), visit_id uuid not null references public.visits(id),
 external_id text not null, task_id text, task_day date not null,
 done_at timestamptz, attempts int not null default 0, last_error text, created_at timestamptz not null default now());
alter table public.auvo_removals enable row level security;
revoke all on public.auvo_removals from anon, authenticated;

create or replace function pcm_private.lock_own_visit(p_visit uuid) returns public.visits
language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); v public.visits%rowtype; adm boolean;
begin
 select role='admin' into adm from public.profiles where id=a and active and role in ('admin','technician');
 if adm is null then raise exception 'Acesso restrito'; end if;
 perform pg_advisory_xact_lock(90301);
 select * into v from public.visits where id=p_visit and status='finalized' for update;
 if not found then raise exception 'Atendimento não localizado'; end if;
 if not adm and v.technician_id<>a then raise exception 'Você só pode alterar os seus próprios atendimentos'; end if;
 if exists(select 1 from public.integration_outbox where visit_id=v.id and status='processing' and claimed_at>now()-interval '10 minutes') then
  raise exception 'O atendimento está sendo enviado pela integração. Aguarde um minuto e tente novamente.'; end if;
 return v;
end $$;

-- desfaz paradas e pendências geradas pelo atendimento
create or replace function pcm_private.undo_state(v public.visits) returns void
language plpgsql security definer set search_path='' as $$
begin
 delete from public.downtime_events where opening_visit_id=v.id and ended_at is null;
 if not exists(select 1 from public.downtime_events where equipment_id=v.equipment_id and ended_at is null) then
  update public.downtime_events set ended_at=null,closing_visit_id=null where id=(select id from public.downtime_events where closing_visit_id=v.id order by started_at desc limit 1);
 end if;
 delete from public.technical_pending where origin_visit_id=v.id and status<>'resolved';
end $$;

create or replace function pcm_private.delete_visit(p_visit uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v public.visits%rowtype; svc text; d date; o public.integration_outbox%rowtype; before jsonb;
begin
 v:=pcm_private.lock_own_visit(p_visit);
 select name into svc from public.service_types where id=v.service_type_id;
 if svc in ('Instalação','Desmontagem') and exists(select 1 from public.visits x join public.service_types s on s.id=x.service_type_id
   where x.equipment_id=v.equipment_id and x.id<>v.id and x.status='finalized' and x.ended_at>v.ended_at and s.name in ('Instalação','Desmontagem')) then
  raise exception 'Existe montagem ou desmontagem posterior deste equipamento. Exclua primeiro a mais recente.'; end if;
 before:=to_jsonb(v)||jsonb_build_object('pendencias',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from public.technical_pending t where t.origin_visit_id=v.id or t.resolved_visit_id=v.id));
 update public.visits set status='void',revision=revision+1,updated_at=now() where id=v.id;
 update public.scheduled_occurrences o2 set status=case when c.ended_at is null then 'open' else 'cycle_closed' end,completed_at=null,completed_visit_id=null
  from public.maintenance_cycles c where c.id=o2.cycle_id and o2.completed_visit_id=v.id;
 perform pcm_private.undo_state(v);
 update public.technical_pending set status='open',resolved_visit_id=null,resolved_at=null,resolution_description=null where resolved_visit_id=v.id;
 update public.launch_requests set status='pending',visit_id=null,completed_at=null where visit_id=v.id;
 update public.maintenance_cases set resolved_visit_id=null where resolved_visit_id=v.id;
 delete from public.visit_book_records where visit_id=v.id;
 -- montagem/desmontagem concluída: volta a situação do equipamento e o ciclo preventivo
 if svc in ('Instalação','Desmontagem') and v.service_status='completed' then
  d:=(v.ended_at at time zone 'America/Sao_Paulo')::date;
  if svc='Instalação' then
   update public.scheduled_occurrences set status='cycle_closed' where status='open' and cycle_id in
    (select id from public.maintenance_cycles where equipment_id=v.equipment_id and ended_at is null and trigger_kind='installation' and trigger_date=d);
   update public.maintenance_cycles set ended_at=now(),end_reason='Atendimento excluído' where equipment_id=v.equipment_id and ended_at is null and trigger_kind='installation' and trigger_date=d;
   update public.equipment set installation_status='unknown' where id=v.equipment_id;
  else
   update public.equipment set installation_status='installed' where id=v.equipment_id;
  end if;
  if not exists(select 1 from public.maintenance_cycles where equipment_id=v.equipment_id and ended_at is null) then
   update public.contracts k set active=true,ends_on=null from public.maintenance_cycles c
    where c.equipment_id=v.equipment_id and c.ended_at=v.ended_at and c.contract_id=k.id
    and not exists(select 1 from public.contracts z where z.equipment_id=v.equipment_id and z.active);
   update public.scheduled_occurrences set status='open' where status='cycle_closed' and cycle_id in
    (select id from public.maintenance_cycles where equipment_id=v.equipment_id and ended_at=v.ended_at);
   update public.maintenance_cycles set ended_at=null,end_reason=null where equipment_id=v.equipment_id and ended_at=v.ended_at;
  end if;
 end if;
 update public.equipment e set operational_status=coalesce(
   (select x.final_state from public.visits x where x.equipment_id=e.id and x.status='finalized' and x.final_state in ('running','running_pending','stopped') order by x.ended_at desc limit 1),
   v.initial_state,e.operational_status) where e.id=v.equipment_id;
 select * into o from public.integration_outbox where visit_id=v.id;
 if found then
  if o.auvo_task_id is not null or o.phase in ('creating','created') then
   insert into public.auvo_removals(visit_id,external_id,task_id,task_day) values(v.id,o.external_id,o.auvo_task_id::text,(v.started_at at time zone 'America/Sao_Paulo')::date);
  end if;
  delete from public.integration_outbox where id=o.id;
 end if;
 perform pcm_private.preventive_sync();
 insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values,reason) values(auth.uid(),'visits',v.id,'update',before,jsonb_build_object('status','void'),'Atendimento excluído');
end $$;

create or replace function pcm_private.edit_visit(p_visit uuid,p jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare v public.visits%rowtype; n public.visits%rowtype; svc public.service_types%rowtype; o public.integration_outbox%rowtype; later boolean; install boolean;
begin
 v:=pcm_private.lock_own_visit(p_visit); n:=v;
 select * into svc from public.service_types where id=v.service_type_id;
 install:=svc.name in ('Instalação','Desmontagem');
 n.started_at:=coalesce((p->>'started_at')::timestamptz,v.started_at);
 n.ended_at:=coalesce((p->>'ended_at')::timestamptz,v.ended_at);
 if p?'description' then n.description:=btrim(p->>'description'); end if;
 if p?'fault_description' then n.fault_description:=btrim(p->>'fault_description'); end if;
 if p?'pending_description' then n.pending_description:=btrim(p->>'pending_description'); end if;
 if p?'parts_used' then n.parts_used:=btrim(p->>'parts_used'); end if;
 if p?'parts_required' then n.parts_required:=btrim(p->>'parts_required'); end if;
 if not install then
  n.final_state:=coalesce(p->>'final_state',v.final_state);
  n.service_status:=coalesce(p->>'service_status',v.service_status);
 end if;
 if n.ended_at<=n.started_at or n.ended_at>now()+interval '5 minutes' then raise exception 'Confira os horários: o término deve ser depois do início e não pode estar no futuro.'; end if;
 if exists(select 1 from public.visits x where x.technician_id=v.technician_id and x.id<>v.id and x.status='finalized' and x.started_at<n.ended_at and x.ended_at>n.started_at) then
  raise exception 'O técnico já tem outro atendimento nesse horário.'; end if;
 if svc.name<>'Manutenção Preventiva mensal' and coalesce(n.description,'')='' then raise exception 'Informe os serviços executados'; end if;
 if not install and (n.final_state not in ('running','running_pending','stopped') and n.final_state is distinct from v.final_state) then raise exception 'Condição inválida'; end if;
 if not install and n.final_state in ('running_pending','stopped') and coalesce(n.pending_description,'')='' then raise exception 'Informe observações e pendências'; end if;
 later:=exists(select 1 from public.visits x where x.equipment_id=v.equipment_id and x.id<>v.id and x.status='finalized' and x.ended_at>least(v.ended_at,n.ended_at));
 if later and n.final_state is distinct from v.final_state then raise exception 'Há atendimento posterior neste equipamento; a condição final deste não pode mais ser alterada.'; end if;
 update public.visits set started_at=n.started_at,ended_at=n.ended_at,description=n.description,fault_description=n.fault_description,pending_description=n.pending_description,
  parts_used=n.parts_used,parts_required=n.parts_required,final_state=n.final_state,service_status=n.service_status,revision=v.revision+1,updated_at=now() where id=v.id;
 if not later and (n.final_state,n.ended_at,n.started_at,n.pending_description,n.parts_required) is distinct from (v.final_state,v.ended_at,v.started_at,v.pending_description,v.parts_required)
    and n.final_state in ('running','running_pending','stopped') then
  perform pcm_private.undo_state(v);
  if n.final_state='stopped' then
   if not exists(select 1 from public.downtime_events where equipment_id=n.equipment_id and ended_at is null) then
    insert into public.downtime_events(equipment_id,opening_visit_id,started_at) values(n.equipment_id,n.id,
     case when svc.kind='preventive' or svc.name in ('Manutenção Preventiva mensal','Manutenção Preventiva avulsa','Ascensão') then n.ended_at else n.started_at end);
   end if;
  else update public.downtime_events set ended_at=greatest(n.ended_at,started_at),closing_visit_id=n.id where equipment_id=n.equipment_id and ended_at is null; end if;
  if (n.final_state in ('running_pending','stopped') or coalesce(n.parts_required,'')<>'') and coalesce(nullif(n.pending_description,''),n.description,'')<>''
     and not exists(select 1 from public.technical_pending where origin_visit_id=n.id) then
   insert into public.technical_pending(equipment_id,origin_visit_id,description,parts_required,safety_blocking,opened_at)
    values(n.equipment_id,n.id,coalesce(nullif(n.pending_description,''),n.description),n.parts_required,null,n.ended_at);
  end if;
  update public.equipment set operational_status=n.final_state where id=n.equipment_id;
 end if;
 -- reenvia à integração: remove a tarefa antiga e cria outra com os dados corrigidos
 select * into o from public.integration_outbox where visit_id=v.id;
 if found then
  if o.auvo_task_id is not null or o.phase in ('creating','created') then
   insert into public.auvo_removals(visit_id,external_id,task_id,task_day) values(v.id,o.external_id,o.auvo_task_id::text,(v.started_at at time zone 'America/Sao_Paulo')::date);
  end if;
  update public.integration_outbox set external_id='MOVE-PCM-'||v.id::text||'-r'||(v.revision+1),auvo_task_id=null,status='pending',phase='queued',attempts=0,
   desired_revision=v.revision+1,sent_revision=0,next_attempt_at=now(),last_error=null,claim_token=null,claimed_at=null where id=o.id;
 end if;
 insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values,reason) values(auth.uid(),'visits',v.id,'update',to_jsonb(v),to_jsonb(n),'Atendimento editado');
end $$;

create or replace function public.pcm_delete_visit(p_visit uuid) returns void language sql set search_path='' as $$ select pcm_private.delete_visit(p_visit) $$;
create or replace function public.pcm_edit_visit(p_visit uuid,p jsonb) returns void language sql set search_path='' as $$ select pcm_private.edit_visit(p_visit,p) $$;
revoke all on function pcm_private.lock_own_visit(uuid), pcm_private.undo_state(public.visits), pcm_private.delete_visit(uuid), pcm_private.edit_visit(uuid,jsonb), public.pcm_delete_visit(uuid), public.pcm_edit_visit(uuid,jsonb) from public, anon;
grant execute on function pcm_private.delete_visit(uuid), pcm_private.edit_visit(uuid,jsonb), public.pcm_delete_visit(uuid), public.pcm_edit_visit(uuid,jsonb) to authenticated;

-- agendamento: também apaga na integração as tarefas excluídas
do $$
declare def text:=pg_get_functiondef('pcm_private.auvo_tick'::regproc); mark text:='if exists(select 1 from public.auvo_delivery_settings where enabled) then';
begin
 if position('auvo-remove' in def)=0 then
  if position(mark in def)=0 then raise exception 'auvo_tick diferente do esperado'; end if;
  execute replace(def,mark,'if exists(select 1 from public.auvo_removals where done_at is null and attempts<30) then perform pcm_private.auvo_call(''auvo-remove'',''{}''::jsonb,k); end if;'||chr(10)||' '||mark);
 end if;
end $$;

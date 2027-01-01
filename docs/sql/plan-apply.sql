-- Salvar um plano cria uma versão nova, publica e aplica aos equipamentos da categoria.
create or replace function pcm_private.save_plan(p_type uuid,p_title text,p_source text,p_items jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare p uuid; n integer; y uuid; total integer:=0; x public.maintenance_cycles%rowtype; month date:=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date;
begin
 if p_title is null or btrim(p_title)='' or jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Plano inválido'; end if;
 if jsonb_array_length(p_items) not between 1 and 2000 then raise exception 'Quantidade inválida de atividades'; end if;
 if exists(select 1 from jsonb_to_recordset(p_items) as a(code text,description text,interval_months integer) where coalesce(btrim(code),'')='' or coalesce(btrim(description),'')='' or interval_months is null or interval_months<1 or interval_months>120) then raise exception 'Atividade inválida'; end if;
 if (select count(distinct btrim(a.code)) from jsonb_to_recordset(p_items) as a(code text))<>jsonb_array_length(p_items) then raise exception 'Códigos duplicados'; end if;
 perform pg_advisory_xact_lock(90301);
 perform pcm_private.preventive_sync();
 select coalesce(max(version),0)+1 into n from public.plan_versions where type_id=p_type;
 insert into public.plan_versions(type_id,version,title,source_reference) values(p_type,n,btrim(p_title),p_source) returning id into p;
 insert into public.plan_items(plan_version_id,code,description,interval_months,subsystem,acceptance_criteria,sort_order)
 select p,btrim(a->>'code'),btrim(a->>'description'),(a->>'interval_months')::integer,a->>'subsystem',a->>'acceptance_criteria',ord::integer from jsonb_array_elements(p_items) with ordinality t(a,ord);
 update public.plan_versions set status='published' where id=p;
 for x in select * from public.maintenance_cycles where type_id=p_type and ended_at is null loop
  update public.maintenance_cycles set ended_at=now(),end_reason='Plano atualizado' where id=x.id;
  insert into public.maintenance_cycles(equipment_id,type_id,contract_id,plan_version_id,first_competence,trigger_kind,trigger_date)
   values(x.equipment_id,x.type_id,x.contract_id,p,x.first_competence,x.trigger_kind,x.trigger_date) returning id into y;
  -- atividades abertas que continuam no plano novo
  insert into public.scheduled_occurrences(cycle_id,plan_version_id,item_id,competence)
   select y,p,ni.id,o.competence from public.scheduled_occurrences o
   join public.plan_items oi on oi.id=o.item_id
   join public.plan_items ni on ni.plan_version_id=p and lower(btrim(ni.description))=lower(btrim(oi.description))
   where o.cycle_id=x.id and o.status='open' on conflict do nothing;
  -- atividades novas entram no mês em aberto; meses anteriores sem correspondência continuam pendentes
  insert into public.scheduled_occurrences(cycle_id,plan_version_id,item_id,competence)
   select y,p,ni.id,m.competence from (select distinct competence from public.scheduled_occurrences where cycle_id=x.id and status='open') m
   join public.plan_items ni on ni.plan_version_id=p
   where not exists(select 1 from public.plan_items oi where oi.plan_version_id=x.plan_version_id and lower(btrim(oi.description))=lower(btrim(ni.description)))
    and (m.competence=month or not exists(select 1 from public.scheduled_occurrences z where z.cycle_id=y and z.competence=m.competence))
   on conflict do nothing;
  update public.scheduled_occurrences set status='cycle_closed' where cycle_id=x.id and status='open';
  total:=total+1;
 end loop;
 perform pcm_private.preventive_sync();
 return jsonb_build_object('plan',p,'equipment',(select count(*) from public.maintenance_cycles where plan_version_id=p and ended_at is null));
end $$;
revoke all on function pcm_private.save_plan(uuid,text,text,jsonb) from public,anon,authenticated;
create or replace function public.pcm_save_plan(p_type uuid,p_title text,p_source text,p_items jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not pcm_private.is_admin() then raise exception 'Acesso restrito'; end if;
 return pcm_private.save_plan(p_type,p_title,p_source,p_items);
end $$;
revoke all on function public.pcm_save_plan(uuid,text,text,jsonb) from public,anon;
grant execute on function public.pcm_save_plan(uuid,text,text,jsonb) to authenticated;

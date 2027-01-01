begin;
create function public.pcm_generate_schedule() returns jsonb language plpgsql security invoker set search_path='' as $$
declare n integer; m integer; today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito'; end if;
perform pg_advisory_xact_lock(90301);
insert into public.maintenance_cycles(equipment_id,type_id,contract_id,plan_version_id,first_competence,trigger_kind,trigger_date)
select e.id,e.type_id,c.id,p.id,date_trunc('month',c.starts_on)::date,'new_contract',c.starts_on
from public.contracts c join public.equipment e on e.id=c.equipment_id and e.client_id=c.client_id
join lateral (select id from public.plan_versions where type_id=e.type_id and status='published' order by version desc limit 1) p on true
where c.active and c.starts_on<=today and (c.ends_on is null or c.ends_on>=today) and e.active and e.installation_status='installed'
and not exists(select 1 from public.maintenance_cycles x where x.equipment_id=e.id and x.ended_at is null)
and not exists(select 1 from public.maintenance_cycles x where x.contract_id=c.id)
on conflict do nothing;
get diagnostics n=row_count;
insert into public.scheduled_occurrences(cycle_id,plan_version_id,item_id,competence)
select x.id,x.plan_version_id,i.id,g.month::date
from public.maintenance_cycles x join public.contracts c on c.id=x.contract_id
join public.plan_items i on i.plan_version_id=x.plan_version_id
cross join lateral generate_series(x.first_competence::timestamp,least(date_trunc('month',today)::date,coalesce(c.ends_on,today)),make_interval(months=>i.interval_months)) g(month)
where x.ended_at is null and c.active and (c.ends_on is null or c.ends_on>=today)
on conflict do nothing;
get diagnostics m=row_count;
return jsonb_build_object('cycles',n,'occurrences',m);
end $$;
revoke all on function public.pcm_generate_schedule() from public,anon;
grant execute on function public.pcm_generate_schedule() to authenticated;
grant insert(equipment_id,type_id,contract_id,plan_version_id,first_competence,trigger_kind,trigger_date) on public.maintenance_cycles to authenticated;
grant insert(cycle_id,plan_version_id,item_id,competence) on public.scheduled_occurrences to authenticated;
create policy pcm_cycle_admin_insert on public.maintenance_cycles for insert to authenticated with check ((select pcm_private.is_admin()));
create policy pcm_occurrence_admin_insert on public.scheduled_occurrences for insert to authenticated with check ((select pcm_private.is_admin()));
commit;
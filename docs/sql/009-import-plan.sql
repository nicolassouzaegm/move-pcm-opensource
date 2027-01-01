begin;
create function public.pcm_import_plan(p_type uuid,p_title text,p_source text,p_items jsonb) returns uuid language plpgsql security invoker set search_path='' as $$
declare v uuid; n integer;
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito'; end if;
if p_title is null or btrim(p_title)='' or jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Plano inválido'; end if;
if jsonb_array_length(p_items) not between 1 and 2000 then raise exception 'Quantidade inválida de atividades'; end if;
if exists(select 1 from jsonb_to_recordset(p_items) as x(code text,description text,interval_months integer,subsystem text,acceptance_criteria text) where coalesce(btrim(code),'')='' or coalesce(btrim(description),'')='' or interval_months is null or interval_months<1 or interval_months>120) then raise exception 'Atividade inválida'; end if;
if (select count(distinct btrim(x.code)) from jsonb_to_recordset(p_items) as x(code text))<>jsonb_array_length(p_items) then raise exception 'Códigos duplicados'; end if;
perform pg_advisory_xact_lock(90302);
select coalesce(max(version),0)+1 into n from public.plan_versions where type_id=p_type;
insert into public.plan_versions(type_id,version,title,source_reference) values(p_type,n,btrim(p_title),p_source) returning id into v;
insert into public.plan_items(plan_version_id,code,description,interval_months,subsystem,acceptance_criteria,sort_order)
select v,btrim(x->>'code'),x->>'description',(x->>'interval_months')::integer,x->>'subsystem',x->>'acceptance_criteria',ord::integer from jsonb_array_elements(p_items) with ordinality as a(x,ord);
return v;
end $$;
revoke all on function public.pcm_import_plan(uuid,text,text,jsonb) from public,anon;
grant execute on function public.pcm_import_plan(uuid,text,text,jsonb) to authenticated;
commit;
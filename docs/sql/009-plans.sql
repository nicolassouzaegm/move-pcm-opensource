begin;
grant insert(type_id,version,title) on public.plan_versions to authenticated;
grant update(title,status) on public.plan_versions to authenticated;
grant insert(plan_version_id,code,description,interval_months,sort_order) on public.plan_items to authenticated;
grant update(code,description,interval_months,sort_order) on public.plan_items to authenticated;
grant delete on public.plan_items to authenticated;
create policy pcm_plan_insert on public.plan_versions for insert to authenticated with check ((select pcm_private.is_admin()) and status='draft');
create policy pcm_plan_update on public.plan_versions for update to authenticated using ((select pcm_private.is_admin()) and status='draft') with check ((select pcm_private.is_admin()) and status in ('draft','published'));
create policy pcm_items_admin on public.plan_items for all to authenticated using ((select pcm_private.is_admin()) and exists(select 1 from public.plan_versions p where p.id=plan_version_id and p.status='draft')) with check ((select pcm_private.is_admin()) and exists(select 1 from public.plan_versions p where p.id=plan_version_id and p.status='draft'));
create function pcm_private.guard_plan() returns trigger language plpgsql set search_path='' as $$ begin
if old.status<>'draft' then raise exception 'Plano publicado é imutável'; end if;
if new.status='published' and not exists(select 1 from public.plan_items where plan_version_id=new.id) then raise exception 'Inclua atividades antes de publicar'; end if;
return new; end $$;
create trigger pcm_guard_plan before update on public.plan_versions for each row execute function pcm_private.guard_plan();
create trigger pcm_audit_plan after insert or update on public.plan_versions for each row execute function pcm_private.audit_change();
commit;
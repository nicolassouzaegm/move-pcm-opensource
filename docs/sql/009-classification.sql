begin;
grant insert(name,mobile) on public.equipment_types to authenticated;
grant update(name) on public.equipment_types to authenticated;
create policy pcm_category_insert on public.equipment_types for insert to authenticated with check ((select pcm_private.is_admin()));
grant update(type_id) on public.equipment to authenticated;
create policy pcm_equipment_classify on public.equipment for update to authenticated using ((select pcm_private.is_admin())) with check ((select pcm_private.is_admin()));
create function pcm_private.guard_classification() returns trigger language plpgsql set search_path='' as $$ begin
if old.type_id is distinct from new.type_id and exists(select 1 from public.maintenance_cycles where equipment_id=old.id and ended_at is null) then raise exception 'Encerre o ciclo ativo antes de alterar a categoria'; end if; return new; end $$;
create trigger pcm_guard_classification before update of type_id on public.equipment for each row execute function pcm_private.guard_classification();
create trigger pcm_audit_classification after update of type_id on public.equipment for each row execute function pcm_private.audit_change();
commit;
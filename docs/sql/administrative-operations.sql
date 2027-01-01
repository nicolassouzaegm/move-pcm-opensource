begin;
create schema if not exists pcm_private;
revoke all on schema pcm_private from public;
grant usage on schema pcm_private to authenticated;
create or replace function pcm_private.is_admin() returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin') $$;
revoke all on function pcm_private.is_admin() from public;
grant execute on function pcm_private.is_admin() to authenticated;
create policy pcm_admin_profiles_read on public.profiles for select to authenticated using ((select pcm_private.is_admin()));
create policy pcm_admin_profiles_update on public.profiles for update to authenticated using ((select pcm_private.is_admin()) and id<>auth.uid()) with check ((select pcm_private.is_admin()) and id<>auth.uid());
create policy pcm_admin_contract_insert on public.contracts for insert to authenticated with check ((select pcm_private.is_admin()));
create policy pcm_admin_contract_update on public.contracts for update to authenticated using ((select pcm_private.is_admin())) with check ((select pcm_private.is_admin()));
create policy pcm_admin_category_update on public.equipment_types for update to authenticated using ((select pcm_private.is_admin())) with check ((select pcm_private.is_admin()));
revoke update on public.profiles,public.equipment_types,public.contracts from authenticated;
grant update(name,role,active) on public.profiles to authenticated;
grant update(mobile) on public.equipment_types to authenticated;
grant update(starts_on,ends_on,active) on public.contracts to authenticated;
grant insert(equipment_id,client_id,starts_on,ends_on,active) on public.contracts to authenticated;
grant select on public.profiles,public.contracts,public.equipment_types,public.audit_events to authenticated;
revoke insert,update,delete,truncate on public.audit_events from authenticated,anon;
create or replace function pcm_private.audit_change() returns trigger language plpgsql security definer set search_path='' as $$ begin
if tg_op='UPDATE' and to_jsonb(old)=to_jsonb(new) then return new; end if;
insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values) values(auth.uid(),tg_table_name,new.id,lower(tg_op),case when tg_op='UPDATE' then to_jsonb(old) else null end,to_jsonb(new)); return new; end $$;
revoke all on function pcm_private.audit_change() from public,anon,authenticated;
create trigger pcm_audit_profiles after insert or update on public.profiles for each row execute function pcm_private.audit_change();
create trigger pcm_audit_categories after insert or update on public.equipment_types for each row execute function pcm_private.audit_change();
create trigger pcm_audit_contracts after insert or update on public.contracts for each row execute function pcm_private.audit_change();
create or replace function pcm_private.validate_contract() returns trigger language plpgsql set search_path='' as $$ begin
if new.ends_on is not null and new.ends_on<new.starts_on then raise exception 'Vigência inválida'; end if;
if new.active then
perform pg_advisory_xact_lock(hashtextextended(new.equipment_id::text,0));
if not exists(select 1 from public.equipment e where e.id=new.equipment_id and e.client_id=new.client_id and e.active) then raise exception 'Equipamento não pertence ao cliente ou está inativo'; end if;
if exists(select 1 from public.contracts c where c.equipment_id=new.equipment_id and c.active and c.id<>new.id and daterange(c.starts_on,c.ends_on,'[]') && daterange(new.starts_on,new.ends_on,'[]')) then raise exception 'Contrato ativo com vigência sobreposta'; end if;
end if; return new; end $$;
create trigger pcm_validate_contract before insert or update on public.contracts for each row execute function pcm_private.validate_contract();
commit;
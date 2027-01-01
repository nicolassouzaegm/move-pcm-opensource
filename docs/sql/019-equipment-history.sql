begin;
create or replace function pcm_private.record_initial_equipment_link() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.equipment_client_history(equipment_id,client_id,valid_from) values(new.id,new.client_id,now());
 return new;
end $$;
revoke all on function pcm_private.record_initial_equipment_link() from public,anon,authenticated;
drop trigger if exists pcm_initial_equipment_link on public.equipment;
create trigger pcm_initial_equipment_link after insert on public.equipment for each row execute function pcm_private.record_initial_equipment_link();
commit;
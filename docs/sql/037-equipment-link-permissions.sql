grant update(client_id,installation_status,active,registry_reviewed_at) on public.equipment to authenticated;
grant insert(equipment_id,client_id,valid_from),update(valid_until) on public.equipment_client_history to authenticated;
create policy equipment_history_admin_insert on public.equipment_client_history for insert to authenticated with check ((select pcm_private.is_admin()));
create policy equipment_history_admin_update on public.equipment_client_history for update to authenticated using ((select pcm_private.is_admin())) with check ((select pcm_private.is_admin()));
create or replace function pcm_private.check_visit_context(v uuid,e uuid,expected_client uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); current_client uuid;
begin
 if not exists(select 1 from public.profiles where id=a and active) then raise exception 'Acesso restrito'; end if;
 if exists(select 1 from public.visits where id=v and technician_id=a and equipment_id=e and client_id=expected_client and status='finalized') then return false;end if;
 select client_id into current_client from public.equipment where id=e and active for update;
 if not found then raise exception 'Pendência: equipamento indisponível.';end if;
 if expected_client is null or current_client is distinct from expected_client then raise exception 'Pendência: o vínculo do equipamento com o cliente mudou. Confira o cliente e o equipamento.';end if;
 return true;
end $$;
revoke all on function pcm_private.check_visit_context(uuid,uuid,uuid) from public,anon;
grant execute on function pcm_private.check_visit_context(uuid,uuid,uuid) to authenticated;
create or replace function public.pcm_finish_corrective(v uuid,e uuid,s timestamptz,f timestamptz,st text,fault text,work text,notes text,used text,needed text,files jsonb,resolutions jsonb,expected_client uuid) returns uuid language plpgsql security invoker set search_path='' as $$
begin perform pcm_private.check_visit_context(v,e,expected_client);return public.pcm_finish_corrective(v,e,s,f,st,fault,work,notes,used,needed,files,resolutions);end $$;
revoke all on function public.pcm_finish_corrective(uuid,uuid,timestamptz,timestamptz,text,text,text,text,text,text,jsonb,jsonb,uuid) from public,anon;
grant execute on function public.pcm_finish_corrective(uuid,uuid,timestamptz,timestamptz,text,text,text,text,text,text,jsonb,jsonb,uuid) to authenticated;
create or replace function public.pcm_finish_installation(v uuid,e uuid,s timestamptz,f timestamptz,operation text,work text,st text,notes text,expected_client uuid) returns uuid language plpgsql security invoker set search_path='' as $$
begin perform pg_advisory_xact_lock(90301);if pcm_private.check_visit_context(v,e,expected_client) then perform pcm_private.check_visit_times(v,e,s,f);end if;return public.pcm_finish_installation(v,e,s,f,operation,work,st,notes);end $$;
revoke all on function public.pcm_finish_installation(uuid,uuid,timestamptz,timestamptz,text,text,text,text,uuid) from public,anon;
grant execute on function public.pcm_finish_installation(uuid,uuid,timestamptz,timestamptz,text,text,text,text,uuid) to authenticated;
create or replace function public.pcm_finish_signed(p_visit uuid,p_equipment uuid,p_start timestamptz,p_end timestamptz,p_state text,p_description text,p_answers jsonb,p_parts_used text,p_parts_required text,p_resolutions jsonb,p_signature text,expected_client uuid,expected_occurrences uuid[]) returns uuid language plpgsql security invoker set search_path='' as $$
declare actual uuid[];
begin
 perform pg_advisory_xact_lock(90301);
 if pcm_private.check_visit_context(p_visit,p_equipment,expected_client) then
  select coalesce(array_agg(o.id order by o.id),'{}'::uuid[]) into actual from public.scheduled_occurrences o join public.maintenance_cycles c on c.id=o.cycle_id where c.equipment_id=p_equipment and c.ended_at is null and o.status='open' and o.competence<=date_trunc('month',p_end at time zone 'America/Sao_Paulo')::date;
  if actual is distinct from (select coalesce(array_agg(x order by x),'{}'::uuid[]) from unnest(expected_occurrences) x) then raise exception 'Pendência: as atividades preventivas em aberto mudaram. Reabra e confira o checklist atualizado.';end if;
 end if;
 return public.pcm_finish_signed(p_visit,p_equipment,p_start,p_end,p_state,p_description,p_answers,p_parts_used,p_parts_required,p_resolutions,p_signature);
end $$;
revoke all on function public.pcm_finish_signed(uuid,uuid,timestamptz,timestamptz,text,text,jsonb,text,text,jsonb,text,uuid,uuid[]) from public,anon;
grant execute on function public.pcm_finish_signed(uuid,uuid,timestamptz,timestamptz,text,text,jsonb,text,text,jsonb,text,uuid,uuid[]) to authenticated;
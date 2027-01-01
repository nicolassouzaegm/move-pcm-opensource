begin;
alter function public.pcm_finish_preventive(uuid,uuid,timestamptz,timestamptz,text,text,jsonb,text,text) set schema pcm_private;
create function public.pcm_finish_preventive(p_visit uuid,p_equipment uuid,p_start timestamptz,p_end timestamptz,p_state text,p_description text,p_answers jsonb,p_parts_used text,p_parts_required text) returns uuid language sql security invoker set search_path='' as $$ select pcm_private.pcm_finish_preventive(p_visit,p_equipment,p_start,p_end,p_state,p_description,p_answers,p_parts_used,p_parts_required) $$;
revoke all on function public.pcm_finish_preventive(uuid,uuid,timestamptz,timestamptz,text,text,jsonb,text,text) from public,anon,authenticated;
grant execute on function pcm_private.pcm_finish_preventive(uuid,uuid,timestamptz,timestamptz,text,text,jsonb,text,text) to authenticated;
grant execute on function public.pcm_finish_preventive(uuid,uuid,timestamptz,timestamptz,text,text,jsonb,text,text) to authenticated;
commit;
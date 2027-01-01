begin;
create function pcm_private.finish_with_resolutions(p_visit uuid,p_equipment uuid,p_start timestamptz,p_end timestamptz,p_state text,p_description text,p_answers jsonb,p_parts_used text,p_parts_required text,p_resolutions jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid; x record;
begin
if jsonb_typeof(p_resolutions) is distinct from 'array' then raise exception 'Resoluções inválidas'; end if;
v:=pcm_private.pcm_finish_preventive(p_visit,p_equipment,p_start,p_end,p_state,p_description,p_answers,p_parts_used,p_parts_required);
for x in select * from jsonb_to_recordset(p_resolutions) as a(pending_id uuid,solution text) loop
perform pcm_private.resolve_pending(x.pending_id,v,x.solution);
end loop;
return v;
end $$;
revoke all on function pcm_private.finish_with_resolutions(uuid,uuid,timestamptz,timestamptz,text,text,jsonb,text,text,jsonb) from public,anon,authenticated;
grant execute on function pcm_private.finish_with_resolutions(uuid,uuid,timestamptz,timestamptz,text,text,jsonb,text,text,jsonb) to authenticated;
create function public.pcm_finish_with_resolutions(p_visit uuid,p_equipment uuid,p_start timestamptz,p_end timestamptz,p_state text,p_description text,p_answers jsonb,p_parts_used text,p_parts_required text,p_resolutions jsonb) returns uuid language sql security invoker set search_path='' as $$ select pcm_private.finish_with_resolutions(p_visit,p_equipment,p_start,p_end,p_state,p_description,p_answers,p_parts_used,p_parts_required,p_resolutions) $$;
revoke all on function public.pcm_finish_with_resolutions(uuid,uuid,timestamptz,timestamptz,text,text,jsonb,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.pcm_finish_with_resolutions(uuid,uuid,timestamptz,timestamptz,text,text,jsonb,text,text,jsonb) to authenticated;
commit;
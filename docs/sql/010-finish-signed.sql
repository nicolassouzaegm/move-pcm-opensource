begin;
create function pcm_private.finish_signed(p_visit uuid,p_equipment uuid,p_start timestamptz,p_end timestamptz,p_state text,p_description text,p_answers jsonb,p_parts_used text,p_parts_required text,p_resolutions jsonb,p_signature text) returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid; existing text;
begin
if auth.uid() is null then raise exception 'Acesso restrito'; end if;
if p_signature is not null and (p_signature not like auth.uid()::text||'/'||p_visit::text||'/signature-%' or not exists(select 1 from storage.objects where bucket_id='pcm-attachments' and name=p_signature and metadata->>'mimetype'='image/png')) then raise exception 'Assinatura indisponível'; end if;
v:=pcm_private.finish_with_resolutions(p_visit,p_equipment,p_start,p_end,p_state,p_description,p_answers,p_parts_used,p_parts_required,p_resolutions);
select signature_path into existing from public.visits where id=v for update;
if existing is not null and existing is distinct from p_signature then raise exception 'Assinatura já registrada'; end if;
if p_signature is not null and existing is null then
insert into public.attachments(visit_id,kind,storage_path,mime_type) values(v,'signature',p_signature,'image/png');
update public.visits set signature_path=p_signature where id=v;
end if;
return v;
end $$;
revoke all on function pcm_private.finish_signed(uuid,uuid,timestamptz,timestamptz,text,text,jsonb,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function pcm_private.finish_signed(uuid,uuid,timestamptz,timestamptz,text,text,jsonb,text,text,jsonb,text) to authenticated;
create function public.pcm_finish_signed(p_visit uuid,p_equipment uuid,p_start timestamptz,p_end timestamptz,p_state text,p_description text,p_answers jsonb,p_parts_used text,p_parts_required text,p_resolutions jsonb,p_signature text) returns uuid language sql security invoker set search_path='' as $$ select pcm_private.finish_signed(p_visit,p_equipment,p_start,p_end,p_state,p_description,p_answers,p_parts_used,p_parts_required,p_resolutions,p_signature) $$;
revoke all on function public.pcm_finish_signed(uuid,uuid,timestamptz,timestamptz,text,text,jsonb,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.pcm_finish_signed(uuid,uuid,timestamptz,timestamptz,text,text,jsonb,text,text,jsonb,text) to authenticated;
commit;